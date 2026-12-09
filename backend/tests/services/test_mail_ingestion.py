import uuid
from collections.abc import AsyncIterator
from datetime import UTC, datetime
from typing import Any

import pytest
from sqlmodel import Session, select

from app.core.config import settings
from app.models import (
    AttachmentStage,
    AttachmentUpload,
    ChunkBase,
    ChunkCreate,
    FinalizedMailResult,
    Mail,
    MailStage,
    MailStageCreate,
    MailStagePublic,
)
from app.services.mail_ingestion_service import MailIngestionService
from app.triage.triage_policy import MailTriageDecision
from tests.utils.fakes import FakeAttachmentStorage, FakeTriageService
from tests.utils.user import create_random_user

pytestmark = pytest.mark.anyio


async def test_finalize_ingestion_rejects_pending_attachments(db: Session) -> None:
    user = create_random_user(db)
    assert user.id is not None
    stage = MailStage(
        user_id=user.id,
        external_id="msg-pending-1",
        sender_email="sender@example.com",
        received_at=datetime.now(UTC),
        subject="Pending attachment",
        body="Body",
    )
    db.add(stage)
    db.commit()
    db.refresh(stage)
    stage_id = stage.id

    attachment_stage = AttachmentStage(
        mail_stage_id=stage_id,
        external_id="attachment-pending-1",
        filename="notes.txt",
        mime_type="text/plain",
        status="pending",
    )
    db.add(attachment_stage)
    db.commit()
    attachment_stage_id = attachment_stage.id

    service = MailIngestionService(session=db)
    with pytest.raises(ValueError, match="still being uploaded"):
        await service.finalize_ingestion(stage_id, user.id)

    db.expire_all()
    persisted_stage = db.get(MailStage, stage_id)
    assert persisted_stage is not None
    assert persisted_stage.status == "receiving"
    assert db.exec(select(Mail).where(Mail.external_id == "msg-pending-1")).all() == []
    assert db.get(AttachmentStage, attachment_stage_id) is not None


async def test_finalize_ingestion_is_idempotent_and_does_not_embed(
    db: Session,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    user = create_random_user(db)
    assert user.id is not None
    stage = MailStage(
        user_id=user.id,
        external_id="msg-finalize-1",
        sender_email="sender@example.com",
        received_at=datetime.now(UTC),
        subject="Finalized",
        body="Body persisted without embeddings",
    )
    db.add(stage)
    db.commit()
    db.refresh(stage)
    stage_id = stage.id

    class EmbeddingServiceMustNotRun:
        async def generate_chunk_embeddings(
            self, chunks: list[ChunkBase]
        ) -> list[ChunkCreate]:
            raise AssertionError("finalize_ingestion should not generate embeddings")

    monkeypatch.setattr(
        "app.extraction.chunk_indexing.EmbeddingService",
        EmbeddingServiceMustNotRun,
    )

    service = MailIngestionService(session=db)
    first = await service.finalize_ingestion(stage_id, user.id)
    second = await service.finalize_ingestion(stage_id, user.id)

    assert first.finalized_in_this_call is True
    assert second.finalized_in_this_call is False
    assert second.mail_id == first.mail_id
    db.expire_all()
    mails = db.exec(select(Mail).where(Mail.external_id == "msg-finalize-1")).all()
    assert len(mails) == 1
    assert mails[0].body == "Body persisted without embeddings"


async def test_persistence_error_after_upload_is_not_retried_as_storage_failure(
    db: Session,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    webhook_user = create_random_user(db)
    assert webhook_user.id is not None
    monkeypatch.setattr(settings, "SUPABASE_STORAGE_URL", "https://storage.example")
    monkeypatch.setattr(settings, "SUPABASE_STORAGE_KEY", "test-key")
    storage = FakeAttachmentStorage()
    # El fake imita solo los métodos de AttachmentStorage que usa el servicio
    service = MailIngestionService(session=db, storage=storage)  # type: ignore[arg-type]
    mail_in = MailStageCreate(
        external_id="msg-persist-err",
        sender_email="sender@example.com",
        received_at=datetime.now(UTC),
        subject="Persist error",
        body=None,
    )
    stage = service.start_ingestion(mail_in=mail_in, user_id=webhook_user.id)
    assert stage.ingestion_id is not None

    original_commit = Session.commit
    commit_calls = {"count": 0}

    def failing_commit(self: Session) -> None:
        commit_calls["count"] += 1
        # El primer commit persiste el stage; el segundo guarda el estado "stored"
        if commit_calls["count"] == 2:
            raise RuntimeError("database unavailable")
        original_commit(self)

    monkeypatch.setattr(Session, "commit", failing_commit)

    with pytest.raises(RuntimeError, match="database unavailable"):
        await service.stage_attachment(
            ingestion_id=stage.ingestion_id,
            user_id=webhook_user.id,
            external_id="gmail-attachment-persist-error",
            filename="notes.txt",
            mime_type="text/plain",
            content=b"notes",
            measured_size=5,
        )

    # Un fallo de persistencia no se interpreta como fallo de Storage: no hay reintentos
    assert len(storage.upload_calls) == 1


class FakeStage:
    id = uuid.uuid4()
    external_id = "mail-external-id"
    status = "completed"
    mail_id = uuid.uuid4()
    result_summary: dict[str, Any] = {}


class FakeSession:
    def get(self, _model: Any, _identifier: Any) -> FakeStage:
        return FakeStage()


class FakeStorage:
    pass


class IngestTestService(MailIngestionService):
    def __init__(self, triage: FakeTriageService) -> None:
        # Fakes mínimos: los métodos que tocan sesión y Storage están sustituidos más abajo
        super().__init__(
            session=FakeSession(),  # type: ignore[arg-type]
            storage=FakeStorage(),  # type: ignore[arg-type]
            triage_service=triage,  # type: ignore[arg-type]
        )
        self.staged_external_ids: list[str] = []
        self.omitted_attachment_summary: list[dict[str, str]] | None = None

    def start_ingestion(
        self, *, mail_in: MailStageCreate, user_id: uuid.UUID
    ) -> MailStagePublic:
        return MailStagePublic(
            ingestion_id=uuid.uuid4(),
            external_id=mail_in.external_id,
            status="receiving",
        )

    async def stage_attachment(
        self,
        *,
        ingestion_id: uuid.UUID,
        user_id: uuid.UUID,
        external_id: str,
        filename: str,
        mime_type: str,
        content: bytes,
        oversize: bool = False,
        measured_size: int,
    ) -> Any:
        self.staged_external_ids.append(external_id)
        return None

    async def finalize_ingestion(
        self,
        ingestion_id: uuid.UUID,
        user_id: uuid.UUID,
        *,
        omitted_attachment_summary: list[dict[str, str]] | None = None,
    ) -> FinalizedMailResult:
        self.omitted_attachment_summary = omitted_attachment_summary
        return FinalizedMailResult(mail_id=uuid.uuid4(), finalized_in_this_call=False)


def _mail_in() -> MailStageCreate:
    return MailStageCreate(
        external_id="external-id",
        sender_email="sender@example.com",
        received_at=datetime.now(UTC),
        subject="Subject",
        body="A substantive message body.",
    )


def _attachment_upload() -> AttachmentUpload:
    return AttachmentUpload(
        external_id="attachment-1",
        filename="brief.pdf",
        mime_type="application/pdf",
        content=b"content",
        oversize=False,
        measured_size=7,
    )


async def test_ingest_does_not_read_attachments_when_triage_blocks() -> None:
    triage = FakeTriageService(
        MailTriageDecision(
            status="blocked", reason="risk_detected", blocked_by="is_spam"
        )
    )
    service = IngestTestService(triage)
    consumed: list[bool] = []

    async def attachments() -> AsyncIterator[AttachmentUpload]:
        consumed.append(True)
        yield _attachment_upload()

    result = await service.ingest_mail(
        mail_in=_mail_in(),
        user_id=uuid.uuid4(),
        attachments=attachments(),
        attachment_external_ids=["attachment-1", "attachment-2"],
    )

    assert result.status == "completed"
    assert consumed == []
    assert service.staged_external_ids == []
    assert service.omitted_attachment_summary == [
        {"external_id": "attachment-1", "reason": "mail_triage_blocked"},
        {"external_id": "attachment-2", "reason": "mail_triage_blocked"},
    ]


async def test_ingest_continues_with_attachments_when_triage_requires_review() -> None:
    triage = FakeTriageService(MailTriageDecision(status="review", reason="empty_body"))
    service = IngestTestService(triage)
    consumed: list[bool] = []

    async def attachments() -> AsyncIterator[AttachmentUpload]:
        consumed.append(True)
        yield _attachment_upload()

    await service.ingest_mail(
        mail_in=_mail_in(),
        user_id=uuid.uuid4(),
        attachments=attachments(),
        attachment_external_ids=["attachment-1"],
    )

    assert consumed == [True]
    assert service.staged_external_ids == ["attachment-1"]
    assert service.omitted_attachment_summary == []

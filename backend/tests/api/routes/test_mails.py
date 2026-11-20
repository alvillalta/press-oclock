import json
import uuid
from collections.abc import Mapping
from datetime import UTC, datetime
from typing import Any

import pytest
from fastapi import UploadFile
from fastapi.testclient import TestClient
from sqlmodel import Session, col, delete, select

from app import crud
from app.api.routes import mails as mails_route
from app.core.config import settings
from app.extraction.attachment_processing import AttachmentProcessingService
from app.extraction.chunk_indexing import ChunkIndexingService
from app.models import (
    Attachment,
    AttachmentStage,
    Chunk,
    ChunkBase,
    ChunkCreate,
    Mail,
    MailStage,
    Source,
    StorageCleanup,
    User,
)
from app.rag.embedding import EmbeddingResponseError
from app.services.storage_cleanup_service import StorageCleanupService
from app.triage.triage_policy import MailTriageDecision
from tests.utils.documents import build_pdf
from tests.utils.fakes import (
    FakeAttachmentStorage,
    FakeEmbeddingService,
    FakeTriageService,
)
from tests.utils.mail import create_random_mail
from tests.utils.user import create_random_user


@pytest.fixture(autouse=True)
def triage(monkeypatch: pytest.MonkeyPatch) -> FakeTriageService:
    # Todas las ingestas de este archivo superan el triaje; sus decisiones se prueban en tests/services
    fake_triage = FakeTriageService(MailTriageDecision(status="continue"))
    monkeypatch.setattr(
        "app.services.mail_ingestion_service.MailTriageService", lambda: fake_triage
    )
    return fake_triage


@pytest.fixture
def webhook_user(db: Session, monkeypatch: pytest.MonkeyPatch) -> User:
    user = create_random_user(db)
    assert user.id is not None
    monkeypatch.setattr(settings, "MAIL_WEBHOOK_USER_ID", user.id)
    return user


@pytest.fixture
def fake_storage(monkeypatch: pytest.MonkeyPatch) -> FakeAttachmentStorage:
    # La ingesta exige credenciales de Storage aunque el cliente real se sustituya
    monkeypatch.setattr(settings, "SUPABASE_STORAGE_URL", "https://storage.example")
    monkeypatch.setattr(settings, "SUPABASE_STORAGE_KEY", "test-key")
    storage = FakeAttachmentStorage()
    # Las rutas y los servicios crean su propio AttachmentStorage, así que se sustituye en cada uso
    for target in (
        "app.services.mail_ingestion_service.AttachmentStorage",
        "app.services.storage_cleanup_service.AttachmentStorage",
        "app.api.routes.mails.AttachmentStorage",
    ):
        monkeypatch.setattr(target, lambda: storage)
    return storage


@pytest.fixture
def fake_embeddings(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(
        "app.extraction.chunk_indexing.EmbeddingService", FakeEmbeddingService
    )


def _ingest_form(
    mail: Mapping[str, object],
    attachment_external_ids: list[str] | None = None,
) -> dict[str, str]:
    return {
        "mail": json.dumps(mail),
        "attachment_external_ids": json.dumps(attachment_external_ids or []),
    }


def test_read_mails(
    client: TestClient, superuser_token_headers: dict[str, str], db: Session
) -> None:
    mail = create_random_mail(db)

    response = client.get(
        f"{settings.API_STR}/mails/",
        headers=superuser_token_headers,
    )

    assert response.status_code == 200
    mail_response = next(item for item in response.json() if item["id"] == str(mail.id))
    received_at = datetime.fromisoformat(
        mail_response["received_at"].replace("Z", "+00:00")
    )
    assert received_at == mail.received_at
    assert mail_response["source_id"] == str(mail.source_id)
    assert "body" not in mail_response


def test_read_mail_returns_original_body(
    client: TestClient, superuser_token_headers: dict[str, str], db: Session
) -> None:
    mail = create_random_mail(db, body="The original body is retained.")

    response = client.get(
        f"{settings.API_STR}/mails/{mail.id}",
        headers=superuser_token_headers,
    )

    assert response.status_code == 200
    assert response.json()["body"] == "The original body is retained."
    received_at = datetime.fromisoformat(
        response.json()["received_at"].replace("Z", "+00:00")
    )
    assert received_at == mail.received_at
    assert response.json()["source_id"] == str(mail.source_id)


def test_read_mail_not_found(
    client: TestClient, superuser_token_headers: dict[str, str]
) -> None:
    response = client.get(
        f"{settings.API_STR}/mails/{uuid.uuid4()}",
        headers=superuser_token_headers,
    )

    assert response.status_code == 404
    assert response.json()["detail"] == "Mail not found"


def test_read_mail_not_enough_permissions(
    client: TestClient, normal_user_token_headers: dict[str, str], db: Session
) -> None:
    mail = create_random_mail(db)

    response = client.get(
        f"{settings.API_STR}/mails/{mail.id}",
        headers=normal_user_token_headers,
    )

    assert response.status_code == 403
    assert response.json()["detail"] == "Not enough permissions"


def test_delete_mail_deletes_its_source_and_chunks(
    client: TestClient, superuser_token_headers: dict[str, str], db: Session
) -> None:
    mail = create_random_mail(db)
    mail_id = mail.id
    source_id = mail.source_id
    crud.create_chunks(
        session=db,
        source_id=source_id,
        chunks_in=[
            ChunkCreate(
                content="A chunk to delete.",
                position=1,
                embedding=[0.0] * settings.EMBEDDING_DIMENSIONS,
            )
        ],
    )
    db.commit()

    response = client.delete(
        f"{settings.API_STR}/mails/{mail_id}",
        headers=superuser_token_headers,
    )

    assert response.status_code == 200
    assert response.json()["message"] == "Mail deleted successfully"
    db.expire_all()
    assert db.get(Mail, mail_id) is None
    assert db.get(Source, source_id) is None
    assert db.exec(select(Chunk).where(Chunk.source_id == source_id)).all() == []


def test_delete_mail_cleans_attachment_sources_chunks_and_storage(
    client: TestClient,
    superuser_token_headers: dict[str, str],
    db: Session,
    fake_storage: FakeAttachmentStorage,
) -> None:
    mail = create_random_mail(db)
    assert mail.user_id is not None
    attachment_source = crud.create_source(
        session=db, origin="attachment", user_id=mail.user_id
    )
    attachment = Attachment(
        mail_id=mail.id,
        source_id=attachment_source.id,
        filename="brief.pdf",
        mime_type="application/pdf",
        storage_path="mails/mail-id/attachments/file-id",
    )
    db.add(attachment)
    db.commit()
    mail_id = mail.id
    attachment_source_id = attachment_source.id
    crud.create_chunks(
        session=db,
        source_id=attachment_source_id,
        chunks_in=[
            ChunkCreate(
                content="An attachment chunk.",
                position=1,
                embedding=[0.0] * settings.EMBEDDING_DIMENSIONS,
            )
        ],
    )
    db.commit()

    response = client.delete(
        f"{settings.API_STR}/mails/{mail_id}",
        headers=superuser_token_headers,
    )

    assert response.status_code == 200
    db.expire_all()
    assert db.get(Mail, mail_id) is None
    assert db.get(Source, attachment_source_id) is None
    assert db.exec(select(Attachment).where(Attachment.mail_id == mail_id)).all() == []
    assert (
        db.exec(select(Chunk).where(Chunk.source_id == attachment_source_id)).all()
        == []
    )
    assert fake_storage.removed_paths == ["mails/mail-id/attachments/file-id"]


@pytest.mark.usefixtures("webhook_user", "fake_embeddings")
def test_ingest_persists_mail_before_indexing_body(
    client: TestClient,
    db: Session,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    observed: dict[str, Any] = {}
    original_index_source_text = ChunkIndexingService.index_source_text

    async def index_after_persist(
        self: ChunkIndexingService, *, source_id: uuid.UUID, text: str
    ) -> None:
        db.expire_all()
        persisted_mail = db.exec(
            select(Mail).where(Mail.source_id == source_id)
        ).first()
        observed["mail_persisted"] = persisted_mail is not None
        observed["body"] = persisted_mail.body if persisted_mail is not None else None
        await original_index_source_text(self, source_id=source_id, text=text)

    monkeypatch.setattr(ChunkIndexingService, "index_source_text", index_after_persist)

    mail_payload = {
        "external_id": "msg-body-order-1",
        "sender": "sender@example.com",
        "received_at": datetime.now(UTC).isoformat(),
        "subject": "Mail body indexing order",
        "body": "Index this body after persisting the mail.",
    }

    response = client.post(
        f"{settings.API_STR}/mails/ingest-mail",
        headers={"X-API-Key": settings.MAKE_API_KEY},
        data=_ingest_form(mail_payload),
    )

    assert response.status_code == 200
    assert observed == {
        "mail_persisted": True,
        "body": mail_payload["body"],
    }


@pytest.mark.usefixtures("fake_embeddings")
def test_ingest_mail_creates_source_and_chunks(
    client: TestClient,
    db: Session,
    webhook_user: User,
    triage: FakeTriageService,
) -> None:
    mail_payload = {
        "external_id": "msg-body-1",
        "sender": "sender@example.com",
        "received_at": datetime.now(UTC).isoformat(),
        "subject": "Mail with a body",
        "body": "The mail body is indexed.",
    }

    response = client.post(
        f"{settings.API_STR}/mails/ingest-mail",
        headers={"X-API-Key": settings.MAKE_API_KEY},
        data=_ingest_form(mail_payload),
    )

    assert response.status_code == 200
    assert triage.calls == 1
    payload = response.json()
    assert payload["status"] == "completed"
    assert payload["result_summary"]["stored_count"] == 0
    mail = db.get(Mail, uuid.UUID(payload["mail_id"]))
    assert mail is not None
    assert mail.body == mail_payload["body"]
    source = db.get(Source, mail.source_id)
    assert source is not None
    assert source.origin == "mail"
    assert source.user_id == webhook_user.id
    chunks = db.exec(select(Chunk).where(Chunk.source_id == source.id)).all()
    assert len(chunks) == 1
    assert chunks[0].content == mail_payload["body"]


@pytest.mark.usefixtures("webhook_user")
@pytest.mark.parametrize("body", [None, ""])
def test_ingest_mail_without_body_does_not_create_chunks(
    client: TestClient,
    db: Session,
    monkeypatch: pytest.MonkeyPatch,
    body: str | None,
) -> None:
    class EmbeddingServiceMustNotRun:
        async def generate_chunk_embeddings(
            self, chunks: list[ChunkBase]
        ) -> list[ChunkCreate]:
            raise AssertionError("Empty mail bodies should not be embedded")

    monkeypatch.setattr(
        "app.extraction.chunk_indexing.EmbeddingService",
        EmbeddingServiceMustNotRun,
    )
    mail_payload = {
        "external_id": "msg-nobody-1",
        "sender": "sender@example.com",
        "received_at": datetime.now(UTC).isoformat(),
        "subject": "Mail without a body",
        "body": body,
    }

    response = client.post(
        f"{settings.API_STR}/mails/ingest-mail",
        headers={"X-API-Key": settings.MAKE_API_KEY},
        data=_ingest_form(mail_payload),
    )

    assert response.status_code == 200
    payload = response.json()
    assert payload["status"] == "completed"
    mail = db.get(Mail, uuid.UUID(payload["mail_id"]))
    assert mail is not None
    assert mail.body == body
    source = db.get(Source, mail.source_id)
    assert source is not None
    assert db.exec(select(Chunk).where(Chunk.source_id == source.id)).all() == []


@pytest.mark.usefixtures("fake_embeddings")
def test_pdf_is_extracted_and_indexed(
    client: TestClient,
    superuser_token_headers: dict[str, str],
    db: Session,
    webhook_user: User,
    fake_storage: FakeAttachmentStorage,
) -> None:
    mail_payload = {
        "external_id": "msg-attach-1",
        "sender": "sender@example.com",
        "received_at": datetime.now(UTC).isoformat(),
        "subject": "Mail with attachment",
        "body": "The body is indexed.",
    }

    response = client.post(
        f"{settings.API_STR}/mails/ingest-mail",
        headers={"X-API-Key": settings.MAKE_API_KEY},
        data=_ingest_form(mail_payload, ["gmail-attachment-1"]),
        files=[("files", ("brief.pdf", build_pdf(), "application/pdf"))],
    )

    assert response.status_code == 200
    payload = response.json()
    assert payload["status"] == "completed"
    assert payload["result_summary"]["stored_count"] == 1
    assert payload["result_summary"]["omitted_count"] == 0
    assert len(fake_storage.upload_calls) == 1
    mail_id = uuid.UUID(payload["mail_id"])
    ingestion_id = uuid.UUID(payload["ingestion_id"])
    db.expire_all()

    mail = db.get(Mail, mail_id)
    assert mail is not None
    assert mail.external_id == mail_payload["external_id"]
    assert mail.body == mail_payload["body"]
    body_chunks = db.exec(select(Chunk).where(Chunk.source_id == mail.source_id)).all()
    assert len(body_chunks) == 1
    assert body_chunks[0].content == mail_payload["body"]
    attachment = db.exec(select(Attachment).where(Attachment.mail_id == mail_id)).one()
    assert attachment.filename == "brief.pdf"
    assert attachment.storage_path.startswith("mails/")
    assert attachment.extraction is not None
    assert "Hello PDF" in attachment.extraction
    assert attachment.extraction_status == "completed"
    assert len(fake_storage.download_calls) == 1
    attachment_source = db.get(Source, attachment.source_id)
    assert attachment_source is not None
    assert attachment_source.origin == "attachment"
    assert attachment_source.user_id == webhook_user.id
    attachment_chunks = db.exec(
        select(Chunk).where(Chunk.source_id == attachment.source_id)
    ).all()
    assert len(attachment_chunks) == 1
    assert attachment_chunks[0].content == attachment.extraction
    assert (
        db.exec(
            select(AttachmentStage).where(AttachmentStage.mail_stage_id == ingestion_id)
        ).all()
        == []
    )
    mail_stage = db.get(MailStage, ingestion_id)
    assert mail_stage is not None
    assert mail_stage.status == "completed"
    assert mail_stage.result_summary["stored_count"] == 1

    mails_response = client.get(
        f"{settings.API_STR}/mails/",
        headers=superuser_token_headers,
    )
    listed_mail = next(
        item for item in mails_response.json() if item["id"] == str(mail_id)
    )
    assert listed_mail["has_attachments"] is True

    mail_detail = client.get(
        f"{settings.API_STR}/mails/{mail_id}",
        headers=superuser_token_headers,
    )
    attachment_metadata = mail_detail.json()["attachments"][0]
    assert attachment_metadata["extraction_status"] == "completed"


@pytest.mark.usefixtures("webhook_user", "fake_embeddings")
def test_ingest_extracts_and_indexes_txt_and_markdown(
    client: TestClient,
    db: Session,
    fake_storage: FakeAttachmentStorage,
) -> None:
    mail_payload = {
        "external_id": "msg-text-attach",
        "sender": "sender@example.com",
        "received_at": datetime.now(UTC).isoformat(),
        "subject": "Text attachments",
        "body": None,
    }

    response = client.post(
        f"{settings.API_STR}/mails/ingest-mail",
        headers={"X-API-Key": settings.MAKE_API_KEY},
        data=_ingest_form(mail_payload, ["attachment-txt", "attachment-md"]),
        files=[
            ("files", ("notes.txt", b"\xef\xbb\xbfplain text", "text/plain")),
            ("files", ("notes.md", b"# Heading", "text/markdown")),
        ],
    )

    assert response.status_code == 200
    mail_id = uuid.UUID(response.json()["mail_id"])
    db.expire_all()
    attachments = db.exec(select(Attachment).where(Attachment.mail_id == mail_id)).all()
    attachments_by_name = {
        attachment.filename: attachment for attachment in attachments
    }
    assert attachments_by_name["notes.txt"].extraction == "plain text"
    assert attachments_by_name["notes.txt"].extraction_status == "completed"
    assert attachments_by_name["notes.md"].extraction == "# Heading"
    assert attachments_by_name["notes.md"].extraction_status == "completed"
    assert len(fake_storage.download_calls) == 2

    for attachment in attachments:
        chunks = db.exec(
            select(Chunk).where(Chunk.source_id == attachment.source_id)
        ).all()
        assert len(chunks) == 1
        assert chunks[0].content == attachment.extraction


@pytest.mark.usefixtures("webhook_user", "fake_storage")
def test_empty_text_extraction_is_stored_without_embeddings(
    client: TestClient,
    db: Session,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    class EmbeddingServiceMustNotRun:
        async def generate_chunk_embeddings(
            self, chunks: list[ChunkBase]
        ) -> list[ChunkCreate]:
            raise AssertionError("Empty attachment text should not be embedded")

    monkeypatch.setattr(
        "app.extraction.chunk_indexing.EmbeddingService", EmbeddingServiceMustNotRun
    )
    mail_payload = {
        "external_id": "msg-empty-text",
        "sender": "sender@example.com",
        "received_at": datetime.now(UTC).isoformat(),
        "subject": "Empty text attachment",
        "body": None,
    }

    response = client.post(
        f"{settings.API_STR}/mails/ingest-mail",
        headers={"X-API-Key": settings.MAKE_API_KEY},
        data=_ingest_form(mail_payload, ["attachment-empty"]),
        files=[("files", ("empty.txt", b"  \n", "text/plain"))],
    )

    assert response.status_code == 200
    mail_id = uuid.UUID(response.json()["mail_id"])
    db.expire_all()
    attachment = db.exec(select(Attachment).where(Attachment.mail_id == mail_id)).one()
    assert attachment.extraction == ""
    assert attachment.extraction_status == "empty"
    assert (
        db.exec(select(Chunk).where(Chunk.source_id == attachment.source_id)).all()
        == []
    )


@pytest.mark.usefixtures("webhook_user", "fake_embeddings", "no_retry_wait")
def test_attachment_download_retries_transient_failures(
    client: TestClient,
    db: Session,
    fake_storage: FakeAttachmentStorage,
) -> None:
    fake_storage.fail_downloads = 2
    mail_payload = {
        "external_id": "msg-dl-retry",
        "sender": "sender@example.com",
        "received_at": datetime.now(UTC).isoformat(),
        "subject": "Download retry",
        "body": None,
    }

    response = client.post(
        f"{settings.API_STR}/mails/ingest-mail",
        headers={"X-API-Key": settings.MAKE_API_KEY},
        data=_ingest_form(mail_payload, ["attachment-download-retry"]),
        files=[("files", ("retry.txt", b"retried content", "text/plain"))],
    )

    assert response.status_code == 200
    assert len(fake_storage.download_calls) == 3
    mail_id = uuid.UUID(response.json()["mail_id"])
    db.expire_all()
    attachment = db.exec(select(Attachment).where(Attachment.mail_id == mail_id)).one()
    assert attachment.extraction == "retried content"
    assert attachment.extraction_status == "completed"


@pytest.mark.usefixtures("webhook_user", "no_retry_wait")
def test_attachment_download_failure_after_retries_marks_extraction_failed(
    client: TestClient,
    db: Session,
    fake_storage: FakeAttachmentStorage,
) -> None:
    fake_storage.fail_downloads = 3
    mail_payload = {
        "external_id": "msg-dl-fail",
        "sender": "sender@example.com",
        "received_at": datetime.now(UTC).isoformat(),
        "subject": "Download failure",
        "body": None,
    }

    response = client.post(
        f"{settings.API_STR}/mails/ingest-mail",
        headers={"X-API-Key": settings.MAKE_API_KEY},
        data=_ingest_form(mail_payload, ["attachment-download-fail"]),
        files=[("files", ("failed.txt", b"never downloaded", "text/plain"))],
    )

    assert response.status_code == 200
    assert len(fake_storage.download_calls) == 3
    mail_id = uuid.UUID(response.json()["mail_id"])
    db.expire_all()
    attachment = db.exec(select(Attachment).where(Attachment.mail_id == mail_id)).one()
    assert attachment.extraction is None
    assert attachment.extraction_status == "failed"


@pytest.mark.usefixtures("webhook_user", "fake_embeddings")
def test_invalid_text_fails_without_retry_and_does_not_block_other_attachments(
    client: TestClient,
    db: Session,
    fake_storage: FakeAttachmentStorage,
) -> None:
    mail_payload = {
        "external_id": "msg-invalid-text",
        "sender": "sender@example.com",
        "received_at": datetime.now(UTC).isoformat(),
        "subject": "Invalid text attachment",
        "body": None,
    }

    response = client.post(
        f"{settings.API_STR}/mails/ingest-mail",
        headers={"X-API-Key": settings.MAKE_API_KEY},
        data=_ingest_form(mail_payload, ["attachment-invalid", "attachment-valid"]),
        files=[
            ("files", ("invalid.txt", b"\xff", "text/plain")),
            ("files", ("valid.txt", b"valid content", "text/plain")),
        ],
    )

    assert response.status_code == 200
    assert len(fake_storage.download_calls) == 2
    mail_id = uuid.UUID(response.json()["mail_id"])
    db.expire_all()
    attachments = db.exec(select(Attachment).where(Attachment.mail_id == mail_id)).all()
    attachments_by_name = {
        attachment.filename: attachment for attachment in attachments
    }
    assert attachments_by_name["invalid.txt"].extraction is None
    assert attachments_by_name["invalid.txt"].extraction_status == "failed"
    assert attachments_by_name["valid.txt"].extraction == "valid content"
    assert attachments_by_name["valid.txt"].extraction_status == "completed"
    assert (
        db.exec(
            select(Chunk).where(
                Chunk.source_id == attachments_by_name["invalid.txt"].source_id
            )
        ).all()
        == []
    )
    assert (
        len(
            db.exec(
                select(Chunk).where(
                    Chunk.source_id == attachments_by_name["valid.txt"].source_id
                )
            ).all()
        )
        == 1
    )


@pytest.mark.usefixtures("webhook_user", "fake_storage")
def test_attachment_indexing_failure_preserves_extracted_text(
    client: TestClient,
    db: Session,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    class FailingEmbeddingService:
        async def generate_chunk_embeddings(
            self, _chunks: list[ChunkBase]
        ) -> list[ChunkCreate]:
            raise RuntimeError("embedding provider unavailable")

    monkeypatch.setattr(
        "app.extraction.chunk_indexing.EmbeddingService", FailingEmbeddingService
    )
    mail_payload = {
        "external_id": "msg-index-fail",
        "sender": "sender@example.com",
        "received_at": datetime.now(UTC).isoformat(),
        "subject": "Attachment indexing failure",
        "body": None,
    }

    response = client.post(
        f"{settings.API_STR}/mails/ingest-mail",
        headers={"X-API-Key": settings.MAKE_API_KEY},
        data=_ingest_form(mail_payload, ["attachment-index-fail"]),
        files=[("files", ("kept.txt", b"keep this text", "text/plain"))],
    )

    assert response.status_code == 200
    mail_id = uuid.UUID(response.json()["mail_id"])
    db.expire_all()
    attachment = db.exec(select(Attachment).where(Attachment.mail_id == mail_id)).one()
    assert attachment.extraction == "keep this text"
    assert attachment.extraction_status == "completed"
    assert (
        db.exec(select(Chunk).where(Chunk.source_id == attachment.source_id)).all()
        == []
    )


@pytest.mark.usefixtures("webhook_user", "fake_embeddings")
def test_repeated_ingest_does_not_duplicate_records(
    client: TestClient,
    db: Session,
    fake_storage: FakeAttachmentStorage,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    process_calls = {"count": 0}
    original_process_mail_attachments = (
        AttachmentProcessingService.process_mail_attachments
    )

    async def counting_process_mail_attachments(
        self: AttachmentProcessingService, *, mail_id: uuid.UUID
    ) -> None:
        process_calls["count"] += 1
        await original_process_mail_attachments(self, mail_id=mail_id)

    monkeypatch.setattr(
        AttachmentProcessingService,
        "process_mail_attachments",
        counting_process_mail_attachments,
    )

    # Cuenta las lecturas de archivo para comprobar que un correo duplicado no consume adjuntos
    read_upload_calls = {"count": 0}
    original_read_upload = mails_route._read_upload

    async def counting_read_upload(upload: UploadFile) -> tuple[bytes, int, bool]:
        read_upload_calls["count"] += 1
        return await original_read_upload(upload)

    monkeypatch.setattr(mails_route, "_read_upload", counting_read_upload)

    mail_payload = {
        "external_id": "msg-repeat-1",
        "sender": "sender@example.com",
        "received_at": datetime.now(UTC).isoformat(),
        "subject": "Repeated ingestion",
        "body": "The body is indexed.",
    }
    request_kwargs: dict[str, Any] = {
        "headers": {"X-API-Key": settings.MAKE_API_KEY},
        "data": _ingest_form(mail_payload, ["gmail-attachment-repeated-1"]),
        "files": [("files", ("brief.pdf", b"%PDF sample", "application/pdf"))],
    }

    first_response = client.post(
        f"{settings.API_STR}/mails/ingest-mail", **request_kwargs
    )
    assert read_upload_calls["count"] == 1

    second_response = client.post(
        f"{settings.API_STR}/mails/ingest-mail", **request_kwargs
    )
    # El segundo request no debe leer los adjuntos: la ingesta ya está completada
    assert read_upload_calls["count"] == 1

    assert first_response.status_code == 200
    assert second_response.status_code == 200
    assert second_response.json()["status"] == "completed"
    assert second_response.json()["mail_id"] == first_response.json()["mail_id"]
    assert len(fake_storage.upload_calls) == 1
    db.expire_all()
    mail_id = uuid.UUID(first_response.json()["mail_id"])
    assert (
        len(
            db.exec(
                select(Mail).where(Mail.external_id == mail_payload["external_id"])
            ).all()
        )
        == 1
    )
    assert (
        len(db.exec(select(Attachment).where(Attachment.mail_id == mail_id)).all()) == 1
    )
    assert process_calls["count"] == 1


@pytest.mark.usefixtures("webhook_user")
def test_ingest_rejects_mismatched_attachment_ids(client: TestClient) -> None:
    mail_payload = {
        "external_id": "msg-mismatch-1",
        "sender": "sender@example.com",
        "received_at": datetime.now(UTC).isoformat(),
        "subject": "Mismatched ids",
        "body": None,
    }

    response = client.post(
        f"{settings.API_STR}/mails/ingest-mail",
        headers={"X-API-Key": settings.MAKE_API_KEY},
        data=_ingest_form(mail_payload, ["gmail-attachment-1", "gmail-attachment-2"]),
        files=[("files", ("brief.pdf", b"%PDF sample", "application/pdf"))],
    )

    assert response.status_code == 422
    assert (
        response.json()["detail"]
        == "attachment_external_ids must have the same length as files"
    )


@pytest.mark.usefixtures("webhook_user")
@pytest.mark.parametrize(
    ("external_id", "expected_status"),
    [("a" * 16, 200), ("a" * 17, 422)],
)
def test_ingest_enforces_mail_external_id_limit(
    client: TestClient,
    external_id: str,
    expected_status: int,
) -> None:
    mail_payload = {
        "external_id": external_id,
        "sender": "sender@example.com",
        "received_at": datetime.now(UTC).isoformat(),
        "subject": "External id limit",
        "body": None,
    }

    response = client.post(
        f"{settings.API_STR}/mails/ingest-mail",
        headers={"X-API-Key": settings.MAKE_API_KEY},
        data=_ingest_form(mail_payload),
    )

    assert response.status_code == expected_status


@pytest.mark.usefixtures("webhook_user", "fake_embeddings")
def test_ingest_accepts_attachment_external_id_at_limit(
    client: TestClient,
    fake_storage: FakeAttachmentStorage,
) -> None:
    mail_payload = {
        "external_id": "b" * 16,
        "sender": "sender@example.com",
        "received_at": datetime.now(UTC).isoformat(),
        "subject": "Attachment external id limit",
        "body": None,
    }

    response = client.post(
        f"{settings.API_STR}/mails/ingest-mail",
        headers={"X-API-Key": settings.MAKE_API_KEY},
        data=_ingest_form(mail_payload, ["c" * 1024]),
        files=[("files", ("notes.txt", b"notes", "text/plain"))],
    )

    assert response.status_code == 200
    assert response.json()["result_summary"]["stored_count"] == 1
    assert len(fake_storage.upload_calls) == 1


@pytest.mark.usefixtures("webhook_user")
def test_ingest_rejects_attachment_external_id_over_limit(
    client: TestClient,
    fake_storage: FakeAttachmentStorage,
) -> None:
    mail_payload = {
        "external_id": "b" * 16,
        "sender": "sender@example.com",
        "received_at": datetime.now(UTC).isoformat(),
        "subject": "Attachment external id limit",
        "body": None,
    }

    response = client.post(
        f"{settings.API_STR}/mails/ingest-mail",
        headers={"X-API-Key": settings.MAKE_API_KEY},
        data=_ingest_form(mail_payload, ["c" * 1025]),
        files=[("files", ("notes.txt", b"notes", "text/plain"))],
    )

    assert response.status_code == 422
    assert response.json()["detail"] == (
        "attachment_external_ids must be a JSON array of strings "
        "between 1 and 1024 characters"
    )
    assert fake_storage.upload_calls == []


def test_unsupported_attachment_is_omitted_without_upload(
    client: TestClient,
    db: Session,
    webhook_user: User,
    fake_storage: FakeAttachmentStorage,
) -> None:
    mail_payload = {
        "external_id": "msg-unsup-1",
        "sender": "sender@example.com",
        "received_at": datetime.now(UTC).isoformat(),
        "subject": "Unsupported attachment",
        "body": None,
    }

    response = client.post(
        f"{settings.API_STR}/mails/ingest-mail",
        headers={"X-API-Key": settings.MAKE_API_KEY},
        data=_ingest_form(mail_payload, ["gmail-archive-1"]),
        files=[("files", ("archive.zip", b"archive", "application/zip"))],
    )

    assert response.status_code == 200
    payload = response.json()
    assert payload["status"] == "completed"
    assert payload["result_summary"]["stored_count"] == 0
    assert payload["result_summary"]["omitted_count"] == 1
    assert payload["result_summary"]["omitted"] == [
        {"external_id": "gmail-archive-1", "reason": "Unsupported file type"}
    ]
    assert fake_storage.upload_calls == []
    mail_id = uuid.UUID(payload["mail_id"])
    ingestion_id = uuid.UUID(payload["ingestion_id"])
    db.expire_all()
    mail = db.get(Mail, mail_id)
    assert mail is not None
    assert db.exec(select(Attachment).where(Attachment.mail_id == mail_id)).all() == []
    sources = db.exec(select(Source).where(Source.user_id == webhook_user.id)).all()
    assert [source.origin for source in sources].count("attachment") == 0
    mail_stage = db.get(MailStage, ingestion_id)
    assert mail_stage is not None
    assert mail_stage.result_summary["omitted_count"] == 1


@pytest.mark.anyio
@pytest.mark.usefixtures("webhook_user", "no_retry_wait", "empty_storage_cleanup_queue")
async def test_storage_upload_retries_three_times_then_omits_attachment(
    client: TestClient,
    db: Session,
    fake_storage: FakeAttachmentStorage,
) -> None:
    fake_storage.fail_uploads = 3
    mail_payload = {
        "external_id": "msg-storage-fail",
        "sender": "sender@example.com",
        "received_at": datetime.now(UTC).isoformat(),
        "subject": "Storage retry",
        "body": None,
    }

    response = client.post(
        f"{settings.API_STR}/mails/ingest-mail",
        headers={"X-API-Key": settings.MAKE_API_KEY},
        data=_ingest_form(mail_payload, ["gmail-attachment-fails"]),
        files=[("files", ("notes.txt", b"notes", "text/plain"))],
    )

    assert response.status_code == 200
    payload = response.json()
    assert payload["status"] == "completed"
    assert payload["result_summary"]["stored_count"] == 0
    assert payload["result_summary"]["omitted_count"] == 1
    assert payload["result_summary"]["omitted"] == [
        {"external_id": "gmail-attachment-fails", "reason": "storage_upload_failed"}
    ]
    assert len(fake_storage.upload_calls) == 3
    assert fake_storage.removed_paths == []
    mail_id = uuid.UUID(payload["mail_id"])
    db.expire_all()
    assert db.get(Mail, mail_id) is not None
    assert db.exec(select(Attachment).where(Attachment.mail_id == mail_id)).all() == []
    assert len(db.exec(select(StorageCleanup)).all()) == 1

    cleanup_count = await StorageCleanupService(
        session=db,
        # El fake imita solo los métodos de AttachmentStorage que usa el servicio
        storage=fake_storage,  # type: ignore[arg-type]
    ).process_pending()
    assert cleanup_count == 1
    assert len(fake_storage.removed_paths) == 1
    db.expire_all()
    assert db.exec(select(StorageCleanup)).all() == []


@pytest.mark.usefixtures("webhook_user", "no_retry_wait", "empty_storage_cleanup_queue")
def test_stage_disappearing_after_successful_upload_is_a_500_and_cleans_storage(
    client: TestClient,
    db: Session,
    fake_storage: FakeAttachmentStorage,
) -> None:
    def delete_stage_after_upload(path: str) -> None:
        stage_id = uuid.UUID(path.rsplit("/", 1)[-1])
        db.exec(delete(AttachmentStage).where(col(AttachmentStage.id) == stage_id))
        db.commit()

    # La subida termina bien, pero el hook borra el stage durante la subida
    fake_storage.on_upload = delete_stage_after_upload
    mail_payload = {
        "external_id": "msg-vanishes-1",
        "sender": "sender@example.com",
        "received_at": datetime.now(UTC).isoformat(),
        "subject": "Stage vanishes",
        "body": None,
    }

    response = client.post(
        f"{settings.API_STR}/mails/ingest-mail",
        headers={"X-API-Key": settings.MAKE_API_KEY},
        data=_ingest_form(mail_payload, ["gmail-attachment-stage-gone"]),
        files=[("files", ("notes.txt", b"notes", "text/plain"))],
    )

    # Inconsistencia interna: 500 y sin reintentar el error como si fuera un fallo de Storage
    assert response.status_code == 500
    assert len(fake_storage.upload_calls) == 1
    db.expire_all()
    assert len(db.exec(select(StorageCleanup)).all()) == 1


@pytest.mark.usefixtures("webhook_user", "no_retry_wait", "empty_storage_cleanup_queue")
def test_stage_disappearing_after_exhausted_uploads_is_a_500_and_cleans_storage(
    client: TestClient,
    db: Session,
    fake_storage: FakeAttachmentStorage,
) -> None:
    def delete_stage_after_upload(path: str) -> None:
        stage_id = uuid.UUID(path.rsplit("/", 1)[-1])
        db.exec(delete(AttachmentStage).where(col(AttachmentStage.id) == stage_id))
        db.commit()

    fake_storage.fail_uploads = 3
    fake_storage.on_upload = delete_stage_after_upload
    mail_payload = {
        "external_id": "msg-vanish-exh",
        "sender": "sender@example.com",
        "received_at": datetime.now(UTC).isoformat(),
        "subject": "Stage vanishes on exhaustion",
        "body": None,
    }

    response = client.post(
        f"{settings.API_STR}/mails/ingest-mail",
        headers={"X-API-Key": settings.MAKE_API_KEY},
        data=_ingest_form(mail_payload, ["gmail-attachment-stage-gone-on-fail"]),
        files=[("files", ("notes.txt", b"notes", "text/plain"))],
    )

    assert response.status_code == 500
    assert len(fake_storage.upload_calls) == 3
    db.expire_all()
    assert len(db.exec(select(StorageCleanup)).all()) == 1


@pytest.mark.usefixtures("webhook_user")
def test_embedding_failure_persists_mail_without_chunks(
    client: TestClient,
    db: Session,
    fake_storage: FakeAttachmentStorage,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    class FailingEmbeddingService:
        async def generate_chunk_embeddings(
            self, chunks: list[ChunkBase]
        ) -> list[ChunkCreate]:
            raise RuntimeError("embedding provider unavailable")

    monkeypatch.setattr(
        "app.extraction.chunk_indexing.EmbeddingService", FailingEmbeddingService
    )
    mail_payload = {
        "external_id": "msg-embed-fail",
        "sender": "sender@example.com",
        "received_at": datetime.now(UTC).isoformat(),
        "subject": "Embedding failure",
        "body": "This body cannot be embedded yet.",
    }
    request_kwargs: dict[str, Any] = {
        "headers": {"X-API-Key": settings.MAKE_API_KEY},
        "data": _ingest_form(mail_payload, ["gmail-attachment-embedding"]),
        "files": [("files", ("notes.txt", b"notes", "text/plain"))],
    }

    response = client.post(f"{settings.API_STR}/mails/ingest-mail", **request_kwargs)

    # El fallo de indexación no impide que la ingesta termine correctamente
    assert response.status_code == 200
    db.expire_all()
    stage = db.exec(
        select(MailStage).where(MailStage.external_id == mail_payload["external_id"])
    ).one()
    assert stage.status == "completed"
    assert stage.mail_id is not None
    assert (
        db.exec(
            select(AttachmentStage).where(AttachmentStage.mail_stage_id == stage.id)
        ).all()
        == []
    )
    mail = db.exec(
        select(Mail).where(Mail.external_id == mail_payload["external_id"])
    ).one()
    assert mail.body == mail_payload["body"]
    assert db.exec(select(Chunk).where(Chunk.source_id == mail.source_id)).all() == []
    attachment = db.exec(select(Attachment).where(Attachment.mail_id == mail.id)).one()
    assert attachment.extraction == "notes"
    assert (
        db.exec(select(Chunk).where(Chunk.source_id == attachment.source_id)).all()
        == []
    )

    monkeypatch.setattr(
        "app.extraction.chunk_indexing.EmbeddingService", FakeEmbeddingService
    )
    retry_response = client.post(
        f"{settings.API_STR}/mails/ingest-mail", **request_kwargs
    )

    assert retry_response.status_code == 200
    retry_payload = retry_response.json()
    assert retry_payload["status"] == "completed"
    assert retry_payload["result_summary"]["already_processed"] is True
    assert retry_payload["mail_id"] == str(mail.id)
    # El correo ya estaba persistido, así que no se repite la subida ni la indexación
    assert len(fake_storage.upload_calls) == 1
    db.expire_all()
    assert db.exec(select(Chunk).where(Chunk.source_id == mail.source_id)).all() == []
    assert (
        db.exec(select(Chunk).where(Chunk.source_id == attachment.source_id)).all()
        == []
    )


@pytest.mark.usefixtures("webhook_user", "fake_storage")
def test_embedding_dimension_mismatch_persists_mail_without_chunks(
    client: TestClient,
    db: Session,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    class MismatchedEmbeddingService:
        async def generate_chunk_embeddings(
            self, chunks: list[ChunkBase]
        ) -> list[ChunkCreate]:
            raise EmbeddingResponseError(
                "Expected an embedding with 1536 dimensions, got 3."
            )

    monkeypatch.setattr(
        "app.extraction.chunk_indexing.EmbeddingService", MismatchedEmbeddingService
    )
    mail_payload = {
        "external_id": "msg-embed-mism",
        "sender": "sender@example.com",
        "received_at": datetime.now(UTC).isoformat(),
        "subject": "Embedding mismatch",
        "body": "This body cannot be embedded yet.",
    }

    response = client.post(
        f"{settings.API_STR}/mails/ingest-mail",
        headers={"X-API-Key": settings.MAKE_API_KEY},
        data=_ingest_form(mail_payload, ["gmail-attachment-embedding-mismatch"]),
        files=[("files", ("notes.txt", b"notes", "text/plain"))],
    )

    # El fallo de indexación no impide que la ingesta termine correctamente
    assert response.status_code == 200
    db.expire_all()
    stage = db.exec(
        select(MailStage).where(MailStage.external_id == mail_payload["external_id"])
    ).one()
    assert stage.status == "completed"
    assert stage.mail_id is not None
    mail = db.exec(
        select(Mail).where(Mail.external_id == mail_payload["external_id"])
    ).one()
    assert db.exec(select(Chunk).where(Chunk.source_id == mail.source_id)).all() == []
    attachment = db.exec(select(Attachment).where(Attachment.mail_id == mail.id)).one()
    assert attachment.extraction == "notes"
    assert (
        db.exec(select(Chunk).where(Chunk.source_id == attachment.source_id)).all()
        == []
    )


@pytest.mark.usefixtures("webhook_user", "fake_embeddings")
def test_ingest_enforces_combined_attachment_limit(
    client: TestClient,
    db: Session,
    fake_storage: FakeAttachmentStorage,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(settings, "MAIL_ATTACHMENT_MAX_BYTES", 5)
    mail_payload = {
        "external_id": "msg-total-limit",
        "sender": "sender@example.com",
        "received_at": datetime.now(UTC).isoformat(),
        "subject": "Combined size limit",
        "body": None,
    }

    response = client.post(
        f"{settings.API_STR}/mails/ingest-mail",
        headers={"X-API-Key": settings.MAKE_API_KEY},
        data=_ingest_form(mail_payload, ["gmail-small-file", "gmail-over-limit-file"]),
        files=[
            ("files", ("one.txt", b"1234", "text/plain")),
            ("files", ("two.txt", b"67", "text/plain")),
        ],
    )

    assert response.status_code == 200
    payload = response.json()
    assert payload["status"] == "completed"
    assert payload["result_summary"]["stored_count"] == 1
    assert payload["result_summary"]["omitted_count"] == 1
    assert payload["result_summary"]["omitted"] == [
        {"external_id": "gmail-over-limit-file", "reason": "Total size limit exceeded"}
    ]
    assert len(fake_storage.upload_calls) == 1
    db.expire_all()
    attachments = db.exec(
        select(Attachment).where(Attachment.mail_id == uuid.UUID(payload["mail_id"]))
    ).all()
    assert len(attachments) == 1
    assert attachments[0].filename == "one.txt"


@pytest.mark.usefixtures("fake_storage")
def test_attachment_access_uses_authorized_signed_url_and_txt_content(
    client: TestClient,
    db: Session,
    superuser_token_headers: dict[str, str],
    normal_user_token_headers: dict[str, str],
) -> None:
    user = create_random_user(db)
    assert user.id is not None
    mail = create_random_mail(db, user_id=user.id)
    attachment_source = crud.create_source(
        session=db, origin="attachment", user_id=user.id
    )
    attachment = Attachment(
        mail_id=mail.id,
        source_id=attachment_source.id,
        filename="notes.txt",
        mime_type="text/plain",
        storage_path="mail/notes.txt",
    )
    db.add(attachment)
    db.commit()
    db.refresh(attachment)

    signed_url_response = client.get(
        f"{settings.API_STR}/mails/{mail.id}/attachments/{attachment.id}/signed-url",
        headers=superuser_token_headers,
    )
    assert signed_url_response.status_code == 200
    assert signed_url_response.json()["url"].startswith("https://storage.example/")

    text_response = client.get(
        f"{settings.API_STR}/mails/{mail.id}/attachments/{attachment.id}/text",
        headers=superuser_token_headers,
    )
    assert text_response.status_code == 200
    assert text_response.text == "plain text"

    denied_response = client.get(
        f"{settings.API_STR}/mails/{mail.id}/attachments/{attachment.id}/signed-url",
        headers=normal_user_token_headers,
    )
    assert denied_response.status_code == 403

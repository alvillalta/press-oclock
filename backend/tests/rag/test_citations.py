from datetime import UTC, datetime
from uuid import UUID, uuid4

from app.core.config import settings
from app.models import (
    Attachment,
    AugmentedChunksGroup,
    Chunk,
    Mail,
    Question,
    Source,
)
from app.rag.augmentation import _group_chunks
from app.rag.citations import get_citations
from app.rag.metadata import get_metadata


def make_chunk(source_id: UUID) -> Chunk:
    return Chunk(
        source_id=source_id,
        content="A relevant chunk.",
        position=1,
        embedding=[0.0] * settings.EMBEDDING_DIMENSIONS,
    )


def test_citations_use_source_and_received_at_fields() -> None:
    source_id = uuid4()
    mail_id = uuid4()
    user_id = uuid4()
    received_at = datetime(2026, 9, 24, 12, 0, tzinfo=UTC)
    chunk = make_chunk(source_id)
    source = Source(id=source_id, origin="mail", user_id=user_id)
    mail = Mail(
        id=mail_id,
        subject="Subject",
        sender_email="sender@example.com",
        received_at=received_at,
        user_id=user_id,
        source_id=source_id,
        external_id="external-id-1",
    )

    grouped_chunks = _group_chunks(
        [(chunk, source)],
        [(source_id, 1, 1)],
    )

    class FakeResult:
        def all(self) -> list[Mail]:
            return [mail]

    class FakeSession:
        calls = 0

        def exec(self, _statement: object) -> FakeResult:
            self.calls += 1
            return FakeResult()

    session = FakeSession()
    enriched_groups = get_metadata(
        # get_metadata solo usa session.exec, que es lo único que implementa el fake
        session=session,  # type: ignore[arg-type]
        augmented_chunk_groups=grouped_chunks,
    )
    assert session.calls == 1

    citations = get_citations([chunk], enriched_groups)

    assert len(citations) == 1
    citation = citations[0].model_dump(mode="json")
    assert citation["source_id"] == str(source_id)
    assert citation["origin"] == "mail"
    assert citation["details"]["mail_id"] == str(mail_id)
    serialized_received_at = datetime.fromisoformat(
        citation["details"]["received_at"].replace("Z", "+00:00")
    )
    assert serialized_received_at == received_at
    assert citation["content"] == chunk.content


def test_attachment_citations_include_parent_mail_and_file_metadata() -> None:
    source_id = uuid4()
    attachment_id = uuid4()
    mail_id = uuid4()
    user_id = uuid4()
    received_at = datetime(2026, 9, 24, 12, 0, tzinfo=UTC)
    chunk = make_chunk(source_id)
    source = Source(id=source_id, origin="attachment", user_id=user_id)
    attachment = Attachment(
        id=attachment_id,
        mail_id=mail_id,
        source_id=source_id,
        filename="brief.pdf",
        mime_type="application/pdf",
        storage_path="private/brief.pdf",
    )
    mail = Mail(
        id=mail_id,
        subject="Subject",
        sender_email="sender@example.com",
        sender_name="Ana García",
        received_at=received_at,
        user_id=user_id,
        source_id=uuid4(),
        external_id="external-id-2",
    )
    grouped_chunks = _group_chunks([(chunk, source)], [(source_id, 1, 1)])

    class FakeResult:
        def all(self) -> list[tuple[Attachment, Mail]]:
            return [(attachment, mail)]

    class FakeSession:
        calls = 0

        def exec(self, _statement: object) -> FakeResult:
            self.calls += 1
            return FakeResult()

    session = FakeSession()
    enriched_groups = get_metadata(
        # get_metadata solo usa session.exec, que es lo único que implementa el fake
        session=session,  # type: ignore[arg-type]
        augmented_chunk_groups=grouped_chunks,
    )
    citation = get_citations([chunk], enriched_groups)[0].model_dump(mode="json")

    assert session.calls == 1
    # El prompt del LLM recibe los datos del correo al que pertenece el adjunto
    prompt_details = enriched_groups[0]["details"]
    assert prompt_details["subject"] == "Subject"
    assert prompt_details["sender_email"] == "sender@example.com"
    assert prompt_details["sender_name"] == "Ana García"
    # La cita guarda y devuelve solo los campos de AttachmentCitationDetails
    assert citation["origin"] == "attachment"
    assert citation["details"] == {
        "mail_id": str(mail_id),
        "attachment_id": str(attachment_id),
        "filename": "brief.pdf",
        "mime_type": "application/pdf",
        "received_at": citation["details"]["received_at"],
    }
    assert (
        datetime.fromisoformat(
            citation["details"]["received_at"].replace("Z", "+00:00")
        )
        == received_at
    )


def test_citations_without_metadata_are_discarded() -> None:
    source_id = uuid4()
    chunk = make_chunk(source_id)
    source = Source(id=source_id, origin="mail", user_id=uuid4())
    grouped_chunks = _group_chunks([(chunk, source)], [(source_id, 1, 1)])

    # El correo ya no existe: la carga de metadatos no devuelve nada para esta fuente
    class FakeResult:
        def all(self) -> list[Mail]:
            return []

    class FakeSession:
        def exec(self, _statement: object) -> FakeResult:
            return FakeResult()

    enriched_groups = get_metadata(
        # get_metadata solo usa session.exec, que es lo único que implementa el fake
        session=FakeSession(),  # type: ignore[arg-type]
        augmented_chunk_groups=grouped_chunks,
    )

    assert get_citations([chunk], enriched_groups) == []


def test_question_serializes_citations_without_sources() -> None:
    question = Question(
        question="¿Qué correos tengo?",
        answer="Respuesta.",
        citations=[{"source_id": str(uuid4())}],
        user_id=uuid4(),
    )

    serialized = question.model_dump(mode="json")

    assert "citations" in serialized
    assert "sources" not in serialized


def test_citations_with_unknown_origin_are_discarded() -> None:
    source_id = uuid4()
    chunk = make_chunk(source_id)
    # details relleno: así solo puede descartarla la falta de constructor, no la de metadatos
    group: AugmentedChunksGroup = {
        "source_id": source_id,
        "origin": "otro",
        "details": {"mail_id": uuid4()},
        "chunk_list": [chunk],
    }

    assert get_citations([chunk], [group]) == []

import uuid

from fastapi.testclient import TestClient
from httpx import Response
from sqlmodel import Session, select

from app.core.config import settings
from app.models import Attachment, Mail, Question, Source, User
from tests.utils.user import create_random_user


def test_create_user(client: TestClient, db: Session) -> None:
    r = client.post(
        f"{settings.API_STR}/private/users/",
        json={
            "email": "pollo@listo.com",
            "password": "password123",
            "first_name": "Pollo",
            "last_name": "Listo",
        },
    )

    assert r.status_code == 200

    data = r.json()

    user = db.exec(select(User).where(User.id == data["id"])).first()

    assert user
    assert user.email == "pollo@listo.com"
    assert user.first_name == "Pollo"
    assert user.last_name == "Listo"


def test_create_mail_with_attachment(client: TestClient, db: Session) -> None:
    user = create_random_user(db)

    r = client.post(
        f"{settings.API_STR}/private/mails/",
        json={
            "user_id": str(user.id),
            "sender_email": "sender@example.com",
            "subject": "Factura",
            "body": "Adjunto la factura.",
            "received_at": "2026-11-20T10:00:00Z",
            "attachments": [
                {"filename": "factura.pdf", "mime_type": "application/pdf"}
            ],
        },
    )

    assert r.status_code == 200
    data = r.json()
    assert data["has_attachments"] is True

    db.expire_all()
    mail = db.get(Mail, uuid.UUID(data["id"]))
    assert mail
    assert mail.user_id == user.id
    assert mail.subject == "Factura"
    mail_source = db.get(Source, mail.source_id)
    assert mail_source
    assert mail_source.origin == "mail"

    attachment = db.exec(select(Attachment).where(Attachment.mail_id == mail.id)).one()
    assert attachment.filename == "factura.pdf"
    assert attachment.extraction_status == "completed"
    attachment_source = db.get(Source, attachment.source_id)
    assert attachment_source
    assert attachment_source.origin == "attachment"
    assert attachment_source.user_id == user.id


MAIL_ID = str(uuid.uuid4())
RECEIVED_AT = "2026-11-20T10:00:00Z"

MAIL_CITATION: dict[str, object] = {
    "source_id": str(uuid.uuid4()),
    "origin": "mail",
    "content": "Adjunto la factura.",
    "details": {
        "mail_id": MAIL_ID,
        "subject": "Factura",
        "sender_name": None,
        "sender_email": "sender@example.com",
        "received_at": RECEIVED_AT,
    },
}

ATTACHMENT_CITATION: dict[str, object] = {
    "source_id": str(uuid.uuid4()),
    "origin": "attachment",
    "content": "Importe total: 120 €",
    "details": {
        "mail_id": MAIL_ID,
        "attachment_id": str(uuid.uuid4()),
        "filename": "factura.pdf",
        "mime_type": "application/pdf",
        "received_at": RECEIVED_AT,
    },
}


def post_question(
    client: TestClient, user_id: uuid.UUID, citations: list[dict[str, object]]
) -> Response:
    return client.post(
        f"{settings.API_STR}/private/questions/",
        json={
            "user_id": str(user_id),
            "question": "¿Qué facturas tengo?",
            "answer": "Una factura.",
            "citations": citations,
        },
    )


def test_create_question_with_citations(client: TestClient, db: Session) -> None:
    user = create_random_user(db)
    citations = [MAIL_CITATION, ATTACHMENT_CITATION]

    r = post_question(client, user.id, citations)

    assert r.status_code == 200
    data = r.json()
    assert data["citations"] == citations

    db.expire_all()
    question = db.get(Question, uuid.UUID(data["id"]))
    assert question
    assert question.user_id == user.id
    assert question.citations == citations


def test_create_question_rejects_citation_without_its_origin_details(
    client: TestClient, db: Session
) -> None:
    user = create_random_user(db)
    # Los details de un correo no valen para una cita de adjunto: le falta attachment_id, filename...
    citation = {**MAIL_CITATION, "origin": "attachment"}

    r = post_question(client, user.id, [citation])

    assert r.status_code == 422

import uuid
from datetime import datetime
from typing import Any

from fastapi import APIRouter
from pydantic import BaseModel, EmailStr

from app import crud
from app.api.deps import SessionDep
from app.core.security import get_password_hash
from app.models import (
    Attachment,
    MailCreate,
    MailPublic,
    QuestionBase,
    QuestionCreate,
    QuestionPublic,
    SourceCitation,
    User,
    UserPublic,
)

router = APIRouter(tags=["private"], prefix="/private")


class PrivateUserCreate(BaseModel):
    email: str
    password: str
    first_name: str | None = None
    last_name: str | None = None


class PrivateAttachmentCreate(BaseModel):
    filename: str
    mime_type: str


class PrivateMailCreate(BaseModel):
    user_id: uuid.UUID
    sender_email: EmailStr
    sender_name: str | None = None
    subject: str | None = None
    body: str | None = None
    received_at: datetime
    attachments: list[PrivateAttachmentCreate] = []


class PrivateQuestionCreate(QuestionBase):
    user_id: uuid.UUID
    answer: str
    citations: list[SourceCitation] = []


@router.post("/users/", response_model=UserPublic)
def create_user(user_in: PrivateUserCreate, session: SessionDep) -> Any:
    """
    Create a new user.
    """

    user = User(
        email=user_in.email,
        first_name=user_in.first_name,
        last_name=user_in.last_name,
        hashed_password=get_password_hash(user_in.password),
    )

    session.add(user)
    session.commit()

    return user


@router.post("/mails/", response_model=MailPublic)
def create_mail(mail_in: PrivateMailCreate, session: SessionDep) -> MailPublic:
    """
    Crea un correo ya procesado y sus adjuntos sin pasar por la ingesta, para sembrar los tests e2e.
    """
    mail = crud.create_mail(
        session=session,
        mail_in=MailCreate(
            # El external_id solo tiene que ser único por usuario: los tests e2e no lo usan
            external_id=uuid.uuid4().hex[:16],
            sender_email=mail_in.sender_email,
            sender_name=mail_in.sender_name,
            subject=mail_in.subject,
            body=mail_in.body,
            received_at=mail_in.received_at,
        ),
        user_id=mail_in.user_id,
    )
    for attachment_in in mail_in.attachments:
        source = crud.create_source(
            session=session, origin="attachment", user_id=mail_in.user_id
        )
        attachment = Attachment(
            mail_id=mail.id,
            source_id=source.id,
            filename=attachment_in.filename,
            mime_type=attachment_in.mime_type,
            # Ruta ficticia: el archivo no existe en Supabase Storage
            storage_path=f"e2e/{mail.id}/{attachment_in.filename}",
            extraction_status="completed",
        )
        attachment.source = source
        session.add(attachment)
    session.commit()
    session.refresh(mail)
    return MailPublic.model_validate(
        mail, update={"has_attachments": bool(mail_in.attachments)}
    )


@router.post("/questions/", response_model=QuestionPublic)
def create_question(
    question_in: PrivateQuestionCreate, session: SessionDep
) -> QuestionPublic:
    """
    Crea una pregunta ya respondida sin pasar por el RAG, para sembrar los tests e2e.
    """
    question = crud.create_question(
        session=session,
        question_in=QuestionCreate(
            question=question_in.question,
            answer=question_in.answer,
            citations=[
                citation.model_dump(mode="json") for citation in question_in.citations
            ],
        ),
        user_id=question_in.user_id,
    )
    return QuestionPublic.model_validate(question)

import uuid
from datetime import UTC, datetime
from typing import Annotated, Any, Literal, Optional, TypedDict

from pgvector.sqlalchemy import Vector
from pydantic import EmailStr, StringConstraints
from sqlalchemy import DateTime, UniqueConstraint
from sqlmodel import JSON, Field, Relationship, SQLModel

from app.core.config import settings

MAX_PAGE_SIZE = 50  # Máximo número de elementos por petición: para paginación y borrado múltiple


def get_datetime_utc() -> datetime:
    return datetime.now(UTC)


# SQLModel tipa sa_type como una clase, pero timezone=True obliga a pasar una instancia de DateTime para evaluarla.
# Any permite pasarla sin que mypy la rechace; en ejecución SQLModel acepta ambas formas.
DATETIME_WITH_TIMEZONE: Any = DateTime(timezone=True)
# Mismo caso: Vector necesita una instancia con las dimensiones del embedding
EMBEDDING_VECTOR: Any = Vector(settings.EMBEDDING_DIMENSIONS)


# USER


class UserBase(SQLModel):
    email: EmailStr = Field(unique=True, index=True, max_length=255)
    is_active: bool = True
    is_superuser: bool = False
    first_name: str | None = Field(default=None, max_length=255)
    last_name: str | None = Field(default=None, max_length=255)


class UserCreate(UserBase):
    password: str = Field(min_length=8, max_length=128)


class UserRegister(SQLModel):
    email: EmailStr = Field(max_length=255)
    password: str = Field(min_length=8, max_length=128)
    first_name: str | None = Field(default=None, max_length=255)
    last_name: str | None = Field(default=None, max_length=255)


# Campos aceptados por el superusuario para poder editar un usuario (PATCH parcial).
class UserUpdate(SQLModel):
    is_active: bool = True
    is_superuser: bool = False
    first_name: str | None = Field(default=None, max_length=255)
    last_name: str | None = Field(default=None, max_length=255)
    password: str | None = Field(default=None, min_length=8, max_length=128)


# Sin email por el mismo motivo que UserUpdate
class UserUpdateMe(SQLModel):
    first_name: str | None = Field(default=None, max_length=255)
    last_name: str | None = Field(default=None, max_length=255)


class UpdatePassword(SQLModel):
    current_password: str = Field(min_length=8, max_length=128)
    new_password: str = Field(min_length=8, max_length=128)


class User(UserBase, table=True):
    id: uuid.UUID = Field(default_factory=uuid.uuid4, primary_key=True)
    hashed_password: str
    created_at: datetime | None = Field(
        default_factory=get_datetime_utc,
        sa_type=DATETIME_WITH_TIMEZONE,
    )
    mails: list["Mail"] = Relationship(back_populates="user", cascade_delete=True)
    questions: list["Question"] = Relationship(
        back_populates="user", cascade_delete=True
    )


class UserPublic(UserBase):
    """Propiedades a devolver vía API de un usuario."""

    id: uuid.UUID
    created_at: datetime | None = None


class UsersPublic(SQLModel):
    """Propiedades a devolver vía API de varios usuarios."""

    data: list[UserPublic]
    count: int


# SOURCE


class Source(SQLModel, table=True):
    id: uuid.UUID = Field(default_factory=uuid.uuid4, primary_key=True)
    origin: str = Field(max_length=50, index=True)
    user_id: uuid.UUID = Field(
        foreign_key="user.id", nullable=False, ondelete="CASCADE", index=True
    )
    created_at: datetime = Field(
        default_factory=get_datetime_utc,
        sa_type=DATETIME_WITH_TIMEZONE,
    )
    # Mail y Attachment son opcionales porque la Source solo puede ser de un tipo de manera que el otro no estará
    mail: Optional["Mail"] = Relationship(
        back_populates="source",
    )
    attachment: Optional["Attachment"] = Relationship(
        back_populates="source",
    )
    chunks: list["Chunk"] = Relationship(back_populates="source", cascade_delete=True)


class CitationBase(SQLModel):
    """Propiedades a devolver vía API para la citación de fuentes en la respuesta a la pregunta de un usuario."""
    source_id: uuid.UUID
    content: str = Field(
        min_length=1,
        max_length=800,
    )


class MailCitationDetails(SQLModel):
    mail_id: uuid.UUID
    subject: str | None
    sender_name: str | None
    sender_email: str
    received_at: datetime


class AttachmentCitationDetails(SQLModel):
    # Un adjunto se abre desde su correo, así que la cita también lleva a él
    mail_id: uuid.UUID
    attachment_id: uuid.UUID
    filename: str
    mime_type: str
    received_at: datetime


class MailCitation(CitationBase):
    origin: Literal["mail"]
    details: MailCitationDetails


class AttachmentCitation(CitationBase):
    origin: Literal["attachment"]
    details: AttachmentCitationDetails

#  Annotated permite añadir un discriminador para que Pydantic pueda deserializar la cita directamente según su origen
SourceCitation = Annotated[
    MailCitation | AttachmentCitation, Field(discriminator="origin")
]


# MAIL
# No recibe external_id ni body por no mostrarlos en MailPublic que hereda este MailBase.
# Esto también implica por qué los stages aparecen más adelante en este archivo dado que MailStagePublic sí muestra external_id (solo podría verlo el admin, no lo expone al usuario)
class MailBase(SQLModel):
    subject: str | None = Field(default=None, max_length=255)
    sender_email: EmailStr = Field(max_length=255)
    sender_name: str | None = Field(default=None, max_length=255)
    received_at: datetime = Field(sa_type=DATETIME_WITH_TIMEZONE)


class MailCreate(MailBase):
    external_id: str = Field(min_length=1, max_length=16)
    body: str | None = Field(default=None, max_length=5000000)


class Mail(MailCreate, table=True):
    id: uuid.UUID = Field(default_factory=uuid.uuid4, primary_key=True)
    user_id: uuid.UUID = Field(
        foreign_key="user.id", nullable=False, ondelete="CASCADE"
    )
    user: User | None = Relationship(back_populates="mails")
    source_id: uuid.UUID = Field(
        foreign_key="source.id", nullable=False, unique=True, ondelete="CASCADE"
    )
    source: Source | None = Relationship(
        back_populates="mail",
    )
    attachments: list["Attachment"] = Relationship(
        back_populates="mail", cascade_delete=True
    )
    created_at: datetime = Field(
        default_factory=get_datetime_utc,
        sa_type=DATETIME_WITH_TIMEZONE,
    )
    __table_args__ = (
        # Condición de refuerzo en la db para que un mismo usuario no pueda tener dos correos con el mismo external_id (Gmail los genera en función de la bandeja de entrada)
        UniqueConstraint("user_id", "external_id", name="uq_mail_user_external_id"),
    )


class MailPublic(MailBase):
    """Propiedades a devolver vía API para la unidad de lista de correos."""

    id: uuid.UUID
    user_id: uuid.UUID
    source_id: uuid.UUID
    created_at: datetime
    has_attachments: bool = False


class MailsPublic(SQLModel):
    """Propiedades a devolver vía API de la lista de correos."""

    data: list[MailPublic]
    count: int


class MailsDelete(SQLModel):
    """Borrado múltiple de correos desde la bandeja de entrada."""

    ids: list[uuid.UUID] = Field(min_length=1, max_length=MAX_PAGE_SIZE)


class AttachmentPublic(SQLModel):
    """Propiedades a devolver de una unidad de Attachment, necesario para definir MailResponse."""

    id: uuid.UUID
    filename: str
    mime_type: str
    extraction_status: Literal["pending", "completed", "failed", "empty"]
    created_at: datetime


class MailResponse(MailPublic):
    """Propiedades a devolver vía API para la vista de un correo individual."""

    body: str | None = None
    attachments: list[AttachmentPublic] = Field(default_factory=list)


# ATTACHMENT


class Attachment(SQLModel, table=True):
    id: uuid.UUID = Field(default_factory=uuid.uuid4, primary_key=True)
    mail_id: uuid.UUID = Field(
        foreign_key="mail.id", nullable=False, ondelete="CASCADE"
    )
    mail: Mail | None = Relationship(back_populates="attachments")
    source_id: uuid.UUID = Field(
        foreign_key="source.id", nullable=False, unique=True, ondelete="CASCADE"
    )
    source: Source | None = Relationship(
        back_populates="attachment",
    )
    filename: str = Field(max_length=255)
    mime_type: str = Field(max_length=255)
    storage_path: str
    extraction: str | None = Field(default=None, max_length=5000000)
    extraction_status: str = Field(default="pending", max_length=30)
    created_at: datetime = Field(
        default_factory=get_datetime_utc,
        sa_type=DATETIME_WITH_TIMEZONE,
    )


class AttachmentSignedUrl(SQLModel):
    """Enlace de descarga del archivo de Supabase Storage a devolver vía API."""

    url: str
    expires_in: int


# MAIL STAGE


class MailStageCreate(MailCreate):
    """Propiedades a recibir vía API (hereda la base de MailCreate)"""


class MailStage(MailStageCreate, table=True):
    """Base de ingesta temporal del correo sobre la que procesar los datos de entrada antes de guardar en la base de datos."""

    __tablename__ = "mail_stage"  # pyright: ignore[reportAssignmentType] -> # SQL no convierte CamelCase a snake_case, hay que ignorar el error para nombres compuestos.
    id: uuid.UUID = Field(default_factory=uuid.uuid4, primary_key=True)
    user_id: uuid.UUID = Field(
        foreign_key="user.id", nullable=False, ondelete="CASCADE", index=True
    )
    mail_id: uuid.UUID | None = Field(
        default=None,
        foreign_key="mail.id",
        ondelete="CASCADE",
        index=True,
    )
    attachments: list["AttachmentStage"] = Relationship(
        back_populates="mail_stage", cascade_delete=True
    )
    status: str = Field(default="receiving", max_length=30)
    total_size_bytes: int = Field(default=0, ge=0)
    result_summary: dict[str, Any] = Field(default_factory=dict, sa_type=JSON)
    created_at: datetime = Field(
        default_factory=get_datetime_utc,
        sa_type=DATETIME_WITH_TIMEZONE,
    )
    __table_args__ = (
        UniqueConstraint(
            "user_id", "external_id", name="uq_mail_stage_user_external_id"
        ),
    )


class FinalizedMailResult(SQLModel):
    """Resultado de la finalización de la ingesta de un correo finalize_ingestion()."""

    mail_id: uuid.UUID
    finalized_in_this_call: bool


class MailStagePublic(SQLModel):
    """Propiedades a devolver de MailStage."""

    ingestion_id: uuid.UUID | None = None
    external_id: str
    status: str
    mail_id: uuid.UUID | None = None
    result_summary: dict[str, Any] = Field(default_factory=dict)


# ATTACHMENT UPLOAD
# Data Transfer Object dedicado a gestionar la subida del archivo del adjunto
class AttachmentUpload(SQLModel):
    """Adjunto ya leído desde la capa HTTP, listo para el staging en la base de datos."""

    external_id: str
    filename: str
    mime_type: str
    content: bytes
    oversize: bool
    measured_size: int


# ATTACHMENT STAGE


class AttachmentStage(SQLModel, table=True):
    """Base de ingesta temporal del adjunto y su enlace de subida a la base de datos."""

    __tablename__ = "attachment_stage"  # pyright: ignore[reportAssignmentType]
    id: uuid.UUID = Field(default_factory=uuid.uuid4, primary_key=True)
    external_id: str = Field(min_length=1, max_length=1024)
    mail_stage_id: uuid.UUID = Field(
        foreign_key="mail_stage.id", nullable=False, ondelete="CASCADE", index=True
    )
    mail_stage: MailStage | None = Relationship(back_populates="attachments")
    filename: str = Field(max_length=255)
    mime_type: str = Field(max_length=255)
    size_bytes: int = Field(default=0, ge=0)
    status: str = Field(default="pending", max_length=30)
    reason: str | None = Field(default=None, max_length=255)
    attempt_count: int = Field(default=0, ge=0)
    storage_path: str | None = Field(default=None)
    created_at: datetime = Field(
        default_factory=get_datetime_utc,
        sa_type=DATETIME_WITH_TIMEZONE,
    )
    __table_args__ = (
        # Condición de refuerzo en la db para que en un correo no pueda haber dos adjuntos con el mismo external_id
        UniqueConstraint(
            "mail_stage_id", "external_id", name="uq_attachment_stage_mail_external_id"
        ),
    )


class AttachmentStagePublic(SQLModel):
    """Propiedades a devolver de AttachmentStage."""

    external_id: str
    status: str
    reason: str | None = None
    attempt_count: int
    size_bytes: int


# STORAGE CLEANUP


class StorageCleanup(SQLModel, table=True):
    """Base de registros a eliminar de Supabase Storage"""

    __tablename__ = "storage_cleanup"  # pyright: ignore[reportAssignmentType]
    id: uuid.UUID = Field(default_factory=uuid.uuid4, primary_key=True)
    storage_path: str = Field(unique=True, index=True)
    attempt_count: int = Field(default=0, ge=0)
    last_error: str | None = None
    created_at: datetime = Field(
        default_factory=get_datetime_utc,
        sa_type=DATETIME_WITH_TIMEZONE,
    )


# CHUNK


class ChunkBase(SQLModel):
    content: str = Field(
        min_length=1,
        max_length=800,
    )
    position: int = Field(gt=0)


class ChunkCreate(ChunkBase):
    embedding: list[float] = Field(
        min_length=settings.EMBEDDING_DIMENSIONS,
        max_length=settings.EMBEDDING_DIMENSIONS,
        sa_type=EMBEDDING_VECTOR,
    )


class Chunk(ChunkCreate, table=True):
    id: uuid.UUID = Field(default_factory=uuid.uuid4, primary_key=True)
    source_id: uuid.UUID = Field(
        foreign_key="source.id", nullable=False, ondelete="CASCADE"
    )
    source: Source | None = Relationship(back_populates="chunks")
    created_at: datetime = Field(
        default_factory=get_datetime_utc,
        sa_type=DATETIME_WITH_TIMEZONE,
    )
    __table_args__ = (
        # Condición de refuerzo en la db para que en una misma source no pueda haber dos chunks ocupando la misma posición
        UniqueConstraint("source_id", "position", name="uq_chunk_source_position"),
    )


class AugmentedChunksGroup(TypedDict):
    source_id: uuid.UUID
    origin: str
    details: dict[str, Any]
    chunk_list: list[Chunk]


# QUESTION


# Propiedades a recibir vía API
class QuestionBase(SQLModel):
    # Field no admite strip_whitespace, así que el recorte va en las restricciones de Annotated, que simplemente envuelve la declaración de un tipo
    question: Annotated[str, StringConstraints(strip_whitespace=True)] = Field(
        min_length=1,
        max_length=25000,
    )


QuestionEmbedding = list[float]


class QuestionCreate(QuestionBase):
    answer: str
    citations: list[dict[str, Any]] = Field(
        default_factory=list, sa_type=JSON
    )  # Citations viene aquí con Any porque como al crearse se trata de un JSON serializado no guarda tipos


class Question(QuestionCreate, table=True):
    id: uuid.UUID = Field(default_factory=uuid.uuid4, primary_key=True)
    user_id: uuid.UUID = Field(
        foreign_key="user.id", nullable=False, ondelete="CASCADE"
    )
    user: User | None = Relationship(back_populates="questions")
    created_at: datetime = Field(
        default_factory=get_datetime_utc,
        sa_type=DATETIME_WITH_TIMEZONE,
    )


# Propiedades a devolver vía API
# No hereda de QuestionCreate para publicar las citas con su forma (SourceCitation) y que el cliente generado la conozca
class QuestionPublic(QuestionBase):
    answer: str
    citations: list[SourceCitation] = Field(default_factory=list)
    id: uuid.UUID
    user_id: uuid.UUID
    created_at: datetime


class QuestionsPublic(SQLModel):
    """Propiedades a devolver vía API de varias preguntas."""

    data: list[QuestionPublic]
    count: int


# OTROS


class Message(SQLModel):
    message: str


# JSON payload containing access token
class Token(SQLModel):
    access_token: str
    token_type: str = "bearer"


# Contents of JWT token
class TokenPayload(SQLModel):
    sub: str | None = None


class NewPassword(SQLModel):
    token: str
    new_password: str = Field(min_length=8, max_length=128)

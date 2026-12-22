import os
import uuid
import warnings
from typing import Annotated, Any, Literal, Self

from pydantic import (
    AnyUrl,
    BeforeValidator,
    EmailStr,
    Field,
    HttpUrl,
    PostgresDsn,
    computed_field,
    model_validator,
)
from pydantic_settings import BaseSettings, SettingsConfigDict


def parse_cors(v: Any) -> list[str] | str:
    if isinstance(v, str) and not v.startswith("["):
        return [i.strip() for i in v.split(",") if i.strip()]
    elif isinstance(v, list | str):
        return v
    raise ValueError(v)


class Settings(BaseSettings):
    # Aplicación, tokens, entorno y CORS
    PROJECT_NAME: str
    model_config = SettingsConfigDict(
        # Use top level .env file (one level above ./backend/)
        # Los tests indican su propio fichero para no cargar nunca el .env real
        env_file=os.environ.get("TEST_ENV_FILE", "../.env"),
        env_ignore_empty=True,
        extra="ignore",
    )
    API_STR: str = "/api"
    SECRET_KEY: str
    # 60 minutes * 24 hours * 8 days = 8 days
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60 * 24 * 8
    FRONTEND_HOST: str = "http://localhost:5173"
    # Sin valor por defecto: "local" monta las rutas /private sin autenticación, así que un despliegue sin la variable debe fallar al arrancar
    ENVIRONMENT: Literal["local", "staging", "production"]
    SENTRY_DSN: HttpUrl | None = None

    BACKEND_CORS_ORIGINS: Annotated[
        list[AnyUrl] | str, BeforeValidator(parse_cors)
    ] = []

    @computed_field  # type: ignore[prop-decorator]
    @property
    def all_cors_origins(self) -> list[str]:
        return [str(origin).rstrip("/") for origin in self.BACKEND_CORS_ORIGINS] + [
            self.FRONTEND_HOST
        ]

    # Base de datos
    POSTGRES_SERVER: str
    POSTGRES_PORT: int = 5432
    POSTGRES_USER: str
    POSTGRES_PASSWORD: str = ""
    POSTGRES_DB: str = ""
    SUPABASE_DATABASE_URL: PostgresDsn | None = None

    @computed_field  # type: ignore[prop-decorator]
    @property
    def SQLALCHEMY_DATABASE_URI(self) -> PostgresDsn:  # Espera una URL de Postgres
        if self.SUPABASE_DATABASE_URL:
            return self.SUPABASE_DATABASE_URL
        return PostgresDsn.build(
            scheme="postgresql+psycopg",
            username=self.POSTGRES_USER,
            password=self.POSTGRES_PASSWORD,
            host=self.POSTGRES_SERVER,
            port=self.POSTGRES_PORT,
            path=self.POSTGRES_DB,
        )

    # Correo SMTP
    SMTP_TLS: bool = True
    SMTP_SSL: bool = False
    SMTP_PORT: int = 587
    SMTP_HOST: str | None = None
    SMTP_USER: str | None = None
    SMTP_PASSWORD: str | None = None
    EMAILS_FROM_EMAIL: EmailStr | None = None
    EMAILS_FROM_NAME: str | None = None

    @model_validator(mode="after")
    def _set_default_emails_from(self) -> Self:
        if not self.EMAILS_FROM_NAME:
            self.EMAILS_FROM_NAME = self.PROJECT_NAME
        return self

    EMAIL_RESET_TOKEN_EXPIRE_HOURS: int = 48

    @property  # Convierte un método en un atributo: la función se ejecuta cada vez que se lee
    def emails_enabled(self) -> bool:
        return bool(self.SMTP_HOST and self.EMAILS_FROM_EMAIL)

    EMAIL_TEST_USER: EmailStr = "test@example.com"

    # Usuarios
    FIRST_SUPERUSER: EmailStr
    FIRST_SUPERUSER_PASSWORD: str

    # Integraciones externas
    MAKE_API_KEY: str
    MAIL_WEBHOOK_USER_ID: uuid.UUID

    MAIL_ATTACHMENT_MAX_BYTES: int = 5_000_000
    MAIL_STAGE_RETENTION_HOURS: int = 24
    MAIL_STAGE_RETENTION_DAYS: int = 30

    SUPABASE_STORAGE_URL: HttpUrl | None = None
    SUPABASE_STORAGE_KEY: str | None = None
    SUPABASE_STORAGE_BUCKET: str = "mail-attachments"

    OPENAI_API_KEY: str
    EMBEDDING_DIMENSIONS: int = Field(
        default=1536, gt=0
    )  # Las dimensiones tienen que venir aquí para contratos con la base de datos, validaciones, etc. que son sensibles a sí algún día se cambia el valor

    TYPESAFE_API_KEY: str

    # Validaciones
    def _check_default_secret(self, var_name: str, value: str | None) -> None:
        if value == "changethis":
            message = (
                f'The value of {var_name} is "changethis", '
                "for security, please change it, at least for deployments."
            )
            if self.ENVIRONMENT == "local":
                warnings.warn(message, stacklevel=1)
            else:
                raise ValueError(message)

    @model_validator(mode="after")
    def _enforce_non_default_secrets(self) -> Self:
        self._check_default_secret("SECRET_KEY", self.SECRET_KEY)
        self._check_default_secret("POSTGRES_PASSWORD", self.POSTGRES_PASSWORD)
        self._check_default_secret(
            "FIRST_SUPERUSER_PASSWORD", self.FIRST_SUPERUSER_PASSWORD
        )

        return self

    @model_validator(mode="after")
    def _enforce_supabase_storage_pair(self) -> Self:
        url_present = bool(self.SUPABASE_STORAGE_URL)
        key_present = bool(self.SUPABASE_STORAGE_KEY)
        if url_present != key_present:
            missing = "SUPABASE_STORAGE_KEY" if url_present else "SUPABASE_STORAGE_URL"
            raise ValueError(
                "Supabase Storage requires both SUPABASE_STORAGE_URL and "
                f"SUPABASE_STORAGE_KEY, but {missing} is not set."
            )
        return self


settings = Settings()  # type: ignore

from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import emails  # type: ignore[import-untyped]
import jwt
from jinja2 import Template
from jwt.exceptions import InvalidTokenError

from app.core import security
from app.core.config import settings
from app.core.logging import get_logger

logger = get_logger(__name__)

EMAIL_LOGO_PATH = Path(__file__).parent / "email-templates" / "assets" / "imagotipo.png"


@dataclass  # @dataclass sirve para agrupar datos internos. A diferencia de Pydantic (SQLModel), no gasta en validar tipos (en este caso no se necesita)
class EmailData:
    html_content: str
    subject: str


def render_email_template(*, template_name: str, context: dict[str, Any]) -> str:
    template_str = (
        Path(__file__).parent / "email-templates" / "build" / template_name  # Path representa el objeto ruta
    ).read_text(encoding="utf-8")  # Abre el archivo de la ruta indicada y devuelve su contenido como string
    html_content = Template(template_str, autoescape=True).render(context)  # Template compila las variables de la plantilla y render las reemplaza por los valores de context
    return html_content


def send_email(
    *,
    email_to: str,
    subject: str = "",
    html_content: str = "",
) -> None:
    message = emails.Message(
        subject=subject,
        html=html_content,
        mail_from=(settings.EMAILS_FROM_NAME, settings.EMAILS_FROM_EMAIL),
    )
    # Incrustado y no enlazado: las plantillas lo usan como cid:imagotipo.png y se ve aunque el frontend no sea público
    message.attach(
        filename=EMAIL_LOGO_PATH.name,
        data=EMAIL_LOGO_PATH.read_bytes(),
        content_disposition="inline",
    )
    smtp_options = {"host": settings.SMTP_HOST, "port": settings.SMTP_PORT}
    if settings.SMTP_TLS:
        smtp_options["tls"] = True
    elif settings.SMTP_SSL:
        smtp_options["ssl"] = True
    if settings.SMTP_USER:
        smtp_options["user"] = settings.SMTP_USER
    if settings.SMTP_PASSWORD:
        smtp_options["password"] = settings.SMTP_PASSWORD
    response = message.send(to=email_to, smtp=smtp_options)
    if response.status_code != 250:  # 250 es la respuesta SMTP de entrega aceptada
        logger.error(
            f"Send email failed: status={response.status_code} error={response.error}"
        )
        return
    logger.info(f"Send email result: {response}")


def generate_test_email(email_to: str) -> EmailData:
    subject = "Correo de prueba"
    html_content = render_email_template(
        template_name="test_email.html",
        context={"project_name": settings.PROJECT_NAME, "email": email_to},
    )
    return EmailData(html_content=html_content, subject=subject)


def generate_reset_password_email(
    *, email_to: str, token: str
) -> EmailData:
    subject = "Recuperación de contraseña"
    link = f"{settings.FRONTEND_HOST}/reset-password?token={token}"
    html_content = render_email_template(
        template_name="reset_password.html",
        context={
            "project_name": settings.PROJECT_NAME,
            "email": email_to,
            "valid_hours": settings.EMAIL_RESET_TOKEN_EXPIRE_HOURS,
            "link": link,
        },
    )
    return EmailData(html_content=html_content, subject=subject)


def generate_new_account_email(
    *, email_to: str, first_name: str | None, username: str, password: str
) -> EmailData:
    subject = "Nueva cuenta"
    html_content = render_email_template(
        template_name="new_account.html",
        context={
            "project_name": settings.PROJECT_NAME,
            "first_name": first_name,
            "username": username,
            "password": password,
            "email": email_to,
            "link": f"{settings.FRONTEND_HOST}/login",
        },
    )
    return EmailData(html_content=html_content, subject=subject)


def generate_welcome_email(*, first_name: str | None) -> EmailData:
    subject = "Tu cuenta está lista"
    html_content = render_email_template(
        template_name="welcome.html",
        context={
            "project_name": settings.PROJECT_NAME,
            "first_name": first_name,
            "link": f"{settings.FRONTEND_HOST}/login",
        },
    )
    return EmailData(html_content=html_content, subject=subject)


def generate_password_reset_token(email: str) -> str:
    delta = timedelta(hours=settings.EMAIL_RESET_TOKEN_EXPIRE_HOURS)
    now = datetime.now(UTC)
    expires = now + delta
    exp = expires.timestamp() # Convierte la fecha a un número de segundos transcurridos desde 1970, que es el formato que espera JWT
    encoded_jwt = jwt.encode(
        {"exp": exp, "nbf": now, "sub": email}, #nbf = not before sub =subject (el usuario al que pertenece el token)
        settings.SECRET_KEY,
        algorithm=security.ALGORITHM,
    )
    return encoded_jwt


def verify_password_reset_token(token: str) -> str | None:
    try:
        decoded_token = jwt.decode(
            token, settings.SECRET_KEY, algorithms=[security.ALGORITHM]
        )
        return str(decoded_token["sub"])
    except InvalidTokenError:
        return None

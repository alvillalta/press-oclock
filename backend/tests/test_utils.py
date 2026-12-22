from unittest.mock import patch

import pytest

from app.core.config import settings
from app.utils import (
    EmailData,
    generate_new_account_email,
    generate_reset_password_email,
    generate_test_email,
    generate_welcome_email,
    send_email,
)

EMAIL = "user@example.com"


@pytest.mark.parametrize(
    ("email_data", "expected_texts"),
    [
        (
            generate_reset_password_email(email_to=EMAIL, token="abc"),
            [
                "Recuperación de contraseña",
                f'href="{settings.FRONTEND_HOST}/reset-password?token=abc"',
            ],
        ),
        (
            generate_new_account_email(
                email_to=EMAIL,
                first_name="Ana",
                username=EMAIL,
                password="secreta123",
            ),
            [
                EMAIL,
                "Hola, Ana.<",
                "Estos son los datos de tu cuenta:",
                "secreta123",
                "Inicia sesión",
                f'href="{settings.FRONTEND_HOST}/login"',
            ],
        ),
        (generate_test_email(email_to=EMAIL), [EMAIL, "envío de correos funciona"]),
        (
            generate_welcome_email(first_name="Ana"),
            [
                "Hola, Ana.<",
                "Te damos la bienvenida",
                "Inicia sesión",
                f'href="{settings.FRONTEND_HOST}/login"',
            ],
        ),
    ],
    ids=["reset_password", "new_account", "test_email", "welcome"],
)
def test_email_templates_render(
    email_data: EmailData, expected_texts: list[str]
) -> None:
    for text in expected_texts:
        assert text in email_data.html_content
    assert "{{" not in email_data.html_content


@pytest.mark.parametrize(
    ("first_name", "greeting"),
    [("Ana", "Hola, Ana.<"), ("<b>Ana</b>", "Hola, &lt;b&gt;Ana&lt;/b&gt;.<")],
    ids=["first_name", "html_is_escaped"],
)
def test_welcome_email_greeting(first_name: str, greeting: str) -> None:
    email_data = generate_welcome_email(first_name=first_name)
    assert greeting in email_data.html_content


def test_reset_password_email_has_no_greeting() -> None:
    email_data = generate_reset_password_email(email_to=EMAIL, token="abc")
    assert "Hola" not in email_data.html_content


@pytest.mark.parametrize(
    "email_data",
    [
        generate_welcome_email(first_name=None),
        generate_new_account_email(
            email_to=EMAIL, first_name=None, username=EMAIL, password="secreta123"
        ),
    ],
    ids=["welcome", "new_account"],
)
def test_email_without_first_name_says_hola(email_data: EmailData) -> None:
    assert "¡Hola!<" in email_data.html_content
    assert "Hola," not in email_data.html_content


@pytest.mark.parametrize(
    ("email_data", "subject"),
    [
        (
            generate_new_account_email(
                email_to=EMAIL, first_name="Ana", username=EMAIL, password="x"
            ),
            "Nueva cuenta",
        ),
        (generate_test_email(email_to=EMAIL), "Correo de prueba"),
        (
            generate_welcome_email(first_name="Ana"),
            "Tu cuenta está lista",
        ),
    ],
    ids=["new_account", "test_email", "welcome"],
)
def test_email_subject_matches_title(email_data: EmailData, subject: str) -> None:
    assert email_data.subject == subject
    assert f"<title>{subject}</title>" in email_data.html_content


def test_reset_password_email_subject_has_no_project_name() -> None:
    email_data = generate_reset_password_email(email_to=EMAIL, token="abc")
    # El remitente ya muestra el nombre del proyecto
    assert email_data.subject == "Recuperación de contraseña"
    assert "<title>Recuperación de contraseña</title>" in email_data.html_content
    assert "Hemos recibido una solicitud" in email_data.html_content


def test_send_email_embeds_logo() -> None:
    email_data = generate_test_email(email_to=EMAIL)
    with (
        patch("app.core.config.settings.SMTP_HOST", "smtp.example.com"),
        patch("app.utils.emails.Message.send", autospec=True) as send,
    ):
        send.return_value.status_code = 250
        send_email(
            email_to=EMAIL,
            subject=email_data.subject,
            html_content=email_data.html_content,
        )

    message = send.call_args.args[0].as_string()
    # El Content-ID debe coincidir con el src de las plantillas o el logo saldría roto
    assert 'src="cid:imagotipo.png"' in email_data.html_content
    assert "Content-ID: <imagotipo.png>" in message

from unittest.mock import patch

from fastapi.testclient import TestClient

from app.core.config import settings

EMAIL = "user@example.com"


def test_test_email(
    client: TestClient, superuser_token_headers: dict[str, str]
) -> None:
    with (
        patch("app.core.config.settings.SMTP_HOST", "smtp.example.com"),
        patch("app.api.routes.utils.send_email") as send_email,
    ):
        r = client.post(
            f"{settings.API_STR}/utils/test-email/",
            headers=superuser_token_headers,
            params={"email_to": EMAIL},
        )

    assert r.status_code == 201
    assert r.json() == {"message": "Correo de prueba enviado"}
    send_email.assert_called_once()
    assert send_email.call_args.kwargs["email_to"] == EMAIL


def test_test_email_emails_disabled(
    client: TestClient, superuser_token_headers: dict[str, str]
) -> None:
    with (
        patch("app.core.config.settings.SMTP_HOST", None),
        patch("app.api.routes.utils.send_email") as send_email,
    ):
        r = client.post(
            f"{settings.API_STR}/utils/test-email/",
            headers=superuser_token_headers,
            params={"email_to": EMAIL},
        )

    assert r.status_code == 503
    assert r.json() == {"detail": "El envío de correos no está configurado"}
    send_email.assert_not_called()

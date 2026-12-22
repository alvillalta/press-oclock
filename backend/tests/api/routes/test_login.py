from unittest.mock import patch

from fastapi.testclient import TestClient
from pwdlib.hashers.bcrypt import BcryptHasher
from sqlmodel import Session

from app.core.config import settings
from app.core.security import get_password_hash, verify_password
from app.crud import create_user
from app.models import User, UserCreate
from app.utils import generate_password_reset_token
from tests.utils.user import user_authentication_headers
from tests.utils.utils import random_email, random_lower_string


def test_get_access_token(client: TestClient) -> None:
    login_data = {
        "username": settings.FIRST_SUPERUSER,
        "password": settings.FIRST_SUPERUSER_PASSWORD,
    }
    r = client.post(f"{settings.API_STR}/login/access-token", data=login_data)
    tokens = r.json()
    assert r.status_code == 200
    assert "access_token" in tokens
    assert tokens["access_token"]


def test_get_access_token_incorrect_password(client: TestClient) -> None:
    login_data = {
        "username": settings.FIRST_SUPERUSER,
        "password": "incorrect",
    }
    r = client.post(f"{settings.API_STR}/login/access-token", data=login_data)
    assert r.status_code == 400


def test_use_access_token(
    client: TestClient, superuser_token_headers: dict[str, str]
) -> None:
    r = client.post(
        f"{settings.API_STR}/login/test-token",
        headers=superuser_token_headers,
    )
    result = r.json()
    assert r.status_code == 200
    assert "email" in result


def test_use_invalid_access_token(client: TestClient) -> None:
    r = client.post(
        f"{settings.API_STR}/login/test-token",
        headers={"Authorization": "Bearer invalid-token"},
    )
    assert r.status_code == 401
    assert r.headers["WWW-Authenticate"] == "Bearer"


def test_recovery_password(
    client: TestClient, normal_user_token_headers: dict[str, str]
) -> None:
    email = settings.EMAIL_TEST_USER
    # Se parchea donde la ruta lo importa: parchear app.utils.send_email no la afectaría
    with (
        patch("app.core.config.settings.SMTP_HOST", "smtp.example.com"),
        patch("app.api.routes.login.send_email") as send_email,
    ):
        r = client.post(
            f"{settings.API_STR}/password-recovery/{email}",
            headers=normal_user_token_headers,
        )

    assert r.status_code == 200
    assert r.json() == {
        "message": "Si ese email está registrado, te hemos enviado un enlace para recuperar la contraseña"
    }
    send_email.assert_called_once()
    assert send_email.call_args.kwargs["email_to"] == email
    assert "/reset-password?token=" in send_email.call_args.kwargs["html_content"]


def test_recovery_password_user_not_exists(
    client: TestClient, normal_user_token_headers: dict[str, str]
) -> None:
    email = "jVgQr@example.com"
    with (
        patch("app.core.config.settings.SMTP_HOST", "smtp.example.com"),
        patch("app.api.routes.login.send_email") as send_email,
    ):
        r = client.post(
            f"{settings.API_STR}/password-recovery/{email}",
            headers=normal_user_token_headers,
        )

    # Mismo 200 y mismo mensaje que si existiera, para no revelar qué emails están registrados
    assert r.status_code == 200
    assert r.json() == {
        "message": "Si ese email está registrado, te hemos enviado un enlace para recuperar la contraseña"
    }
    send_email.assert_not_called()


def test_recovery_password_emails_disabled(
    client: TestClient, normal_user_token_headers: dict[str, str]
) -> None:
    email = settings.EMAIL_TEST_USER
    with (
        patch("app.core.config.settings.SMTP_HOST", None),
        patch("app.api.routes.login.send_email") as send_email,
    ):
        r = client.post(
            f"{settings.API_STR}/password-recovery/{email}",
            headers=normal_user_token_headers,
        )

    assert r.status_code == 503
    send_email.assert_not_called()


def test_reset_password(client: TestClient, db: Session) -> None:
    email = random_email()
    password = random_lower_string()
    new_password = random_lower_string()

    user_create = UserCreate(
        email=email,
        first_name="Test",
        last_name="User",
        password=password,
        is_active=True,
        is_superuser=False,
    )
    user = create_user(session=db, user_create=user_create)
    token = generate_password_reset_token(email=email)
    headers = user_authentication_headers(client=client, email=email, password=password)
    data = {"new_password": new_password, "token": token}

    r = client.post(
        f"{settings.API_STR}/reset-password/",
        headers=headers,
        json=data,
    )

    assert r.status_code == 200
    assert r.json() == {"message": "Contraseña actualizada correctamente"}

    db.refresh(user)
    verified, _ = verify_password(new_password, user.hashed_password)
    assert verified


def test_reset_password_invalid_token(
    client: TestClient, superuser_token_headers: dict[str, str]
) -> None:
    data = {"new_password": "changethis", "token": "invalid"}
    r = client.post(
        f"{settings.API_STR}/reset-password/",
        headers=superuser_token_headers,
        json=data,
    )
    response = r.json()

    assert "detail" in response
    assert r.status_code == 400
    assert response["detail"] == "Token no válido"


def test_login_with_bcrypt_password_upgrades_to_argon2(
    client: TestClient, db: Session
) -> None:
    email = random_email()
    password = random_lower_string()

    # Hash bcrypt creado a mano: simula una contraseña guardada antes del paso a argon2
    bcrypt_hasher = BcryptHasher()
    bcrypt_hash = bcrypt_hasher.hash(password)
    assert bcrypt_hash.startswith("$2")  # Los hashes de bcrypt empiezan por $2

    user = User(email=email, hashed_password=bcrypt_hash, is_active=True)
    db.add(user)
    db.commit()
    db.refresh(user)

    assert user.hashed_password.startswith("$2")

    login_data = {"username": email, "password": password}
    r = client.post(f"{settings.API_STR}/login/access-token", data=login_data)
    assert r.status_code == 200
    tokens = r.json()
    assert "access_token" in tokens

    db.refresh(user)

    assert user.hashed_password.startswith("$argon2")

    verified, updated_hash = verify_password(password, user.hashed_password)
    assert verified
    # Al ser ya argon2, la siguiente verificación no pide volver a actualizarlo
    assert updated_hash is None


def test_login_with_argon2_password_keeps_hash(client: TestClient, db: Session) -> None:
    email = random_email()
    password = random_lower_string()

    # get_password_hash genera argon2, el algoritmo actual
    argon2_hash = get_password_hash(password)
    assert argon2_hash.startswith("$argon2")

    user = User(email=email, hashed_password=argon2_hash, is_active=True)
    db.add(user)
    db.commit()
    db.refresh(user)

    original_hash = user.hashed_password

    login_data = {"username": email, "password": password}
    r = client.post(f"{settings.API_STR}/login/access-token", data=login_data)
    assert r.status_code == 200
    tokens = r.json()
    assert "access_token" in tokens

    db.refresh(user)

    assert user.hashed_password == original_hash
    assert user.hashed_password.startswith("$argon2")

import uuid
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient
from sqlmodel import Session, select

from app import crud
from app.core.config import settings
from app.core.security import verify_password
from app.models import Chunk, ChunkCreate, Mail, Source, User, UserCreate
from tests.utils.mail import create_random_mail
from tests.utils.user import create_random_user, user_authentication_headers
from tests.utils.utils import random_email, random_lower_string


def test_get_users_superuser_me(
    client: TestClient, superuser_token_headers: dict[str, str]
) -> None:
    r = client.get(f"{settings.API_STR}/users/me", headers=superuser_token_headers)
    current_user = r.json()
    assert current_user
    assert current_user["is_active"] is True
    assert current_user["is_superuser"]
    assert current_user["email"] == settings.FIRST_SUPERUSER


def test_get_users_normal_user_me(
    client: TestClient, normal_user_token_headers: dict[str, str]
) -> None:
    r = client.get(f"{settings.API_STR}/users/me", headers=normal_user_token_headers)
    current_user = r.json()
    assert current_user
    assert current_user["is_active"] is True
    assert current_user["is_superuser"] is False
    assert current_user["email"] == settings.EMAIL_TEST_USER


def test_create_user_new_email(
    client: TestClient, superuser_token_headers: dict[str, str], db: Session
) -> None:
    email = random_email()
    password = random_lower_string()
    data = {"email": email, "password": password}
    # La ruta solo envía el correo si hay SMTP configurado; send_email se parchea donde la ruta lo importa
    with (
        patch("app.core.config.settings.SMTP_HOST", "smtp.example.com"),
        patch("app.api.routes.users.send_email") as send_email,
    ):
        r = client.post(
            f"{settings.API_STR}/users/",
            headers=superuser_token_headers,
            json=data,
        )

    assert 200 <= r.status_code < 300
    created_user = r.json()
    user = crud.get_user_by_email(session=db, email=email)
    assert user
    assert user.email == created_user["email"]
    send_email.assert_called_once()
    assert send_email.call_args.kwargs["email_to"] == email


def test_get_existing_user_as_superuser(
    client: TestClient, superuser_token_headers: dict[str, str], db: Session
) -> None:
    email = random_email()
    password = random_lower_string()
    user_in = UserCreate(email=email, password=password)
    user = crud.create_user(session=db, user_create=user_in)
    user_id = user.id
    r = client.get(
        f"{settings.API_STR}/users/{user_id}",
        headers=superuser_token_headers,
    )
    assert 200 <= r.status_code < 300
    api_user = r.json()
    existing_user = crud.get_user_by_email(session=db, email=email)
    assert existing_user
    assert existing_user.email == api_user["email"]


def test_get_non_existing_user_as_superuser(
    client: TestClient, superuser_token_headers: dict[str, str]
) -> None:
    r = client.get(
        f"{settings.API_STR}/users/{uuid.uuid4()}",
        headers=superuser_token_headers,
    )
    assert r.status_code == 404
    assert r.json() == {"detail": "Usuario no encontrado"}


def test_get_existing_user_current_user(client: TestClient, db: Session) -> None:
    username = random_email()
    password = random_lower_string()
    user_in = UserCreate(email=username, password=password)
    user = crud.create_user(session=db, user_create=user_in)
    user_id = user.id

    login_data = {
        "username": username,
        "password": password,
    }
    r = client.post(f"{settings.API_STR}/login/access-token", data=login_data)
    tokens = r.json()
    a_token = tokens["access_token"]
    headers = {"Authorization": f"Bearer {a_token}"}

    r = client.get(
        f"{settings.API_STR}/users/{user_id}",
        headers=headers,
    )
    assert 200 <= r.status_code < 300
    api_user = r.json()
    existing_user = crud.get_user_by_email(session=db, email=username)
    assert existing_user
    assert existing_user.email == api_user["email"]


def test_get_existing_user_permissions_error(
    db: Session,
    client: TestClient,
    normal_user_token_headers: dict[str, str],
) -> None:
    user = create_random_user(db)

    r = client.get(
        f"{settings.API_STR}/users/{user.id}",
        headers=normal_user_token_headers,
    )
    assert r.status_code == 403
    assert r.json() == {"detail": "El usuario no tiene suficientes privilegios"}


def test_get_non_existing_user_permissions_error(
    client: TestClient,
    normal_user_token_headers: dict[str, str],
) -> None:
    user_id = uuid.uuid4()

    r = client.get(
        f"{settings.API_STR}/users/{user_id}",
        headers=normal_user_token_headers,
    )
    assert r.status_code == 403
    assert r.json() == {"detail": "El usuario no tiene suficientes privilegios"}


def test_create_user_existing_username(
    client: TestClient, superuser_token_headers: dict[str, str], db: Session
) -> None:
    email = random_email()
    # El email hace de nombre de usuario
    password = random_lower_string()
    user_in = UserCreate(email=email, password=password)
    crud.create_user(session=db, user_create=user_in)
    data = {"email": email, "password": password}
    r = client.post(
        f"{settings.API_STR}/users/",
        headers=superuser_token_headers,
        json=data,
    )
    created_user = r.json()
    assert r.status_code == 400
    assert "_id" not in created_user


def test_create_user_by_normal_user(
    client: TestClient, normal_user_token_headers: dict[str, str]
) -> None:
    email = random_email()
    password = random_lower_string()
    data = {"email": email, "password": password}
    r = client.post(
        f"{settings.API_STR}/users/",
        headers=normal_user_token_headers,
        json=data,
    )
    assert r.status_code == 403


def test_retrieve_users(
    client: TestClient, superuser_token_headers: dict[str, str], db: Session
) -> None:
    email = random_email()
    password = random_lower_string()
    user_in = UserCreate(email=email, password=password)
    crud.create_user(session=db, user_create=user_in)

    email2 = random_email()
    password2 = random_lower_string()
    user_in2 = UserCreate(email=email2, password=password2)
    crud.create_user(session=db, user_create=user_in2)

    r = client.get(f"{settings.API_STR}/users/", headers=superuser_token_headers)
    all_users = r.json()

    assert len(all_users["data"]) > 1
    assert "count" in all_users
    for item in all_users["data"]:
        assert "email" in item


def test_retrieve_users_pages_without_overlap(
    client: TestClient, superuser_token_headers: dict[str, str], db: Session
) -> None:
    users = [create_random_user(db) for _ in range(3)]
    # Misma fecha en todos: el orden lo decide el id
    created_at = users[-1].created_at
    for user in users:
        user.created_at = created_at
    db.add_all(users)
    db.commit()
    expected_ids = sorted((str(user.id) for user in users), reverse=True)

    pages = [
        client.get(
            f"{settings.API_STR}/users/",
            headers=superuser_token_headers,
            params={"skip": skip, "limit": 2},
        ).json()
        for skip in (0, 2)
    ]

    total = len(db.exec(select(User.id)).all())
    assert [page["count"] for page in pages] == [total, total]
    ids = [item["id"] for page in pages for item in page["data"]]
    assert ids[:3] == expected_ids


@pytest.mark.parametrize("params", [{"limit": 0}, {"limit": 51}, {"skip": -1}])
def test_retrieve_users_rejects_out_of_range_pagination(
    client: TestClient,
    superuser_token_headers: dict[str, str],
    params: dict[str, int],
) -> None:
    response = client.get(
        f"{settings.API_STR}/users/", headers=superuser_token_headers, params=params
    )

    assert response.status_code == 422


def test_update_user_me(client: TestClient, db: Session) -> None:
    # Usuario propio: cambiar el nombre de EMAIL_TEST_USER afectaría a otros tests
    password = random_lower_string()
    user_in = UserCreate(email=random_email(), password=password)
    user = crud.create_user(session=db, user_create=user_in)
    headers = user_authentication_headers(
        client=client, email=user.email, password=password
    )
    data = {"first_name": "Updated", "last_name": "Name"}
    r = client.patch(
        f"{settings.API_STR}/users/me",
        headers=headers,
        json=data,
    )
    assert r.status_code == 200
    updated_user = r.json()
    assert updated_user["email"] == user.email
    assert updated_user["first_name"] == "Updated"
    assert updated_user["last_name"] == "Name"

    db.refresh(user)
    assert user.first_name == "Updated"
    assert user.last_name == "Name"


def test_update_user_me_only_last_name_keeps_first_name(
    client: TestClient, db: Session
) -> None:
    # Nombre y apellidos se guardan por separado: cambiar uno no debe borrar el otro
    password = random_lower_string()
    user_in = UserCreate(
        email=random_email(), password=password, first_name="Ana", last_name="Ruiz"
    )
    user = crud.create_user(session=db, user_create=user_in)
    headers = user_authentication_headers(
        client=client, email=user.email, password=password
    )
    r = client.patch(
        f"{settings.API_STR}/users/me",
        headers=headers,
        json={"last_name": "García"},
    )
    assert r.status_code == 200
    assert r.json()["first_name"] == "Ana"
    assert r.json()["last_name"] == "García"

    db.refresh(user)
    assert user.first_name == "Ana"
    assert user.last_name == "García"


def test_update_user_me_ignores_email(client: TestClient, db: Session) -> None:
    password = random_lower_string()
    original_email = random_email()
    user = crud.create_user(
        session=db, user_create=UserCreate(email=original_email, password=password)
    )
    headers = user_authentication_headers(
        client=client, email=original_email, password=password
    )

    r = client.patch(
        f"{settings.API_STR}/users/me",
        headers=headers,
        json={"email": random_email()},
    )

    assert r.status_code == 200
    assert r.json()["email"] == original_email
    db.refresh(user)
    assert user.email == original_email


def test_update_password_me(client: TestClient, db: Session) -> None:
    # Usuario propio: si el test falla a mitad, el superusuario compartido no se queda
    # con una contraseña distinta y los demás tests pueden seguir iniciando sesión
    password = random_lower_string()
    user_in = UserCreate(email=random_email(), password=password)
    user = crud.create_user(session=db, user_create=user_in)
    headers = user_authentication_headers(
        client=client, email=user.email, password=password
    )
    new_password = random_lower_string()
    data = {
        "current_password": password,
        "new_password": new_password,
    }
    r = client.patch(
        f"{settings.API_STR}/users/me/password",
        headers=headers,
        json=data,
    )
    assert r.status_code == 200
    updated_user = r.json()
    assert updated_user["message"] == "Contraseña actualizada correctamente"

    db.refresh(user)
    verified, _ = verify_password(new_password, user.hashed_password)
    assert verified


def test_update_password_me_incorrect_password(
    client: TestClient, superuser_token_headers: dict[str, str]
) -> None:
    new_password = random_lower_string()
    data = {"current_password": new_password, "new_password": new_password}
    r = client.patch(
        f"{settings.API_STR}/users/me/password",
        headers=superuser_token_headers,
        json=data,
    )
    assert r.status_code == 400
    updated_user = r.json()
    assert updated_user["detail"] == "Contraseña incorrecta"


def test_update_password_me_same_password_error(
    client: TestClient, superuser_token_headers: dict[str, str]
) -> None:
    data = {
        "current_password": settings.FIRST_SUPERUSER_PASSWORD,
        "new_password": settings.FIRST_SUPERUSER_PASSWORD,
    }
    r = client.patch(
        f"{settings.API_STR}/users/me/password",
        headers=superuser_token_headers,
        json=data,
    )
    assert r.status_code == 400
    updated_user = r.json()
    assert (
        updated_user["detail"] == "La nueva contraseña no puede ser igual a la actual"
    )


def test_register_user_sends_welcome_email(client: TestClient) -> None:
    email = random_email()
    data = {"email": email, "password": random_lower_string(), "first_name": "Ana"}
    # La ruta solo envía el correo si hay SMTP configurado; send_email se parchea donde la ruta lo importa
    with (
        patch("app.core.config.settings.SMTP_HOST", "smtp.example.com"),
        patch("app.api.routes.users.send_email") as send_email,
    ):
        r = client.post(f"{settings.API_STR}/users/signup", json=data)

    assert r.status_code == 200
    send_email.assert_called_once()
    assert send_email.call_args.kwargs["email_to"] == email
    assert send_email.call_args.kwargs["subject"] == "Tu cuenta está lista"
    assert "Hola, Ana." in send_email.call_args.kwargs["html_content"]


def test_register_user_without_smtp_skips_email(client: TestClient) -> None:
    data = {"email": random_email(), "password": random_lower_string()}
    with (
        patch("app.core.config.settings.SMTP_HOST", None),
        patch("app.api.routes.users.send_email") as send_email,
    ):
        r = client.post(f"{settings.API_STR}/users/signup", json=data)

    assert r.status_code == 200
    send_email.assert_not_called()


def test_register_user(client: TestClient, db: Session) -> None:
    email = random_email()
    password = random_lower_string()
    first_name = random_lower_string()
    last_name = random_lower_string()
    data = {
        "email": email,
        "password": password,
        "first_name": first_name,
        "last_name": last_name,
    }
    r = client.post(
        f"{settings.API_STR}/users/signup",
        json=data,
    )
    assert r.status_code == 200
    created_user = r.json()
    assert created_user["email"] == email
    assert created_user["first_name"] == first_name
    assert created_user["last_name"] == last_name

    user_query = select(User).where(User.email == email)
    user_db = db.exec(user_query).first()
    assert user_db
    assert user_db.email == email
    assert user_db.first_name == first_name
    assert user_db.last_name == last_name
    verified, _ = verify_password(password, user_db.hashed_password)
    assert verified


def test_register_user_already_exists_error(client: TestClient) -> None:
    password = random_lower_string()
    data = {
        "email": settings.FIRST_SUPERUSER,
        "password": password,
        "first_name": random_lower_string(),
    }
    r = client.post(
        f"{settings.API_STR}/users/signup",
        json=data,
    )
    assert r.status_code == 400
    assert r.json()["detail"] == "Ya existe un usuario con este email"


def test_update_user(
    client: TestClient, superuser_token_headers: dict[str, str], db: Session
) -> None:
    username = random_email()
    password = random_lower_string()
    user_in = UserCreate(email=username, password=password)
    user = crud.create_user(session=db, user_create=user_in)

    data = {"first_name": "Updated_first_name", "last_name": "Updated_last_name"}
    r = client.patch(
        f"{settings.API_STR}/users/{user.id}",
        headers=superuser_token_headers,
        json=data,
    )
    assert r.status_code == 200
    updated_user = r.json()

    assert updated_user["first_name"] == "Updated_first_name"
    assert updated_user["last_name"] == "Updated_last_name"

    user_query = select(User).where(User.email == username)
    user_db = db.exec(user_query).first()
    db.refresh(user_db)
    assert user_db
    assert user_db.first_name == "Updated_first_name"
    assert user_db.last_name == "Updated_last_name"


def test_update_user_not_exists(
    client: TestClient, superuser_token_headers: dict[str, str]
) -> None:
    data = {"first_name": "Updated_first_name"}
    r = client.patch(
        f"{settings.API_STR}/users/{uuid.uuid4()}",
        headers=superuser_token_headers,
        json=data,
    )
    assert r.status_code == 404
    assert r.json()["detail"] == "No existe ningún usuario con ese id"


def test_update_user_ignores_email(
    client: TestClient, superuser_token_headers: dict[str, str], db: Session
) -> None:
    original_email = random_email()
    user = crud.create_user(
        session=db,
        user_create=UserCreate(email=original_email, password=random_lower_string()),
    )

    r = client.patch(
        f"{settings.API_STR}/users/{user.id}",
        headers=superuser_token_headers,
        json={"email": random_email()},
    )

    assert r.status_code == 200
    assert r.json()["email"] == original_email
    db.refresh(user)
    assert user.email == original_email


def test_delete_user_me(client: TestClient, db: Session) -> None:
    email = random_email()
    password = random_lower_string()
    user_in = UserCreate(email=email, password=password)
    user = crud.create_user(session=db, user_create=user_in)
    user_id = user.id

    login_data = {
        "username": email,
        "password": password,
    }
    r = client.post(f"{settings.API_STR}/login/access-token", data=login_data)
    tokens = r.json()
    a_token = tokens["access_token"]
    headers = {"Authorization": f"Bearer {a_token}"}

    r = client.delete(
        f"{settings.API_STR}/users/me",
        headers=headers,
    )
    assert r.status_code == 200
    deleted_user = r.json()
    assert deleted_user["message"] == "Usuario eliminado correctamente"
    result = db.exec(select(User).where(User.id == user_id)).first()
    assert result is None

    user_query = select(User).where(User.id == user_id)
    user_db = db.execute(user_query).first()
    assert user_db is None


def test_delete_user_me_as_superuser(
    client: TestClient, superuser_token_headers: dict[str, str]
) -> None:
    r = client.delete(
        f"{settings.API_STR}/users/me",
        headers=superuser_token_headers,
    )
    assert r.status_code == 403
    response = r.json()
    assert response["detail"] == "Los superusuarios no pueden eliminarse a sí mismos"


def test_delete_user_super_user(
    client: TestClient, superuser_token_headers: dict[str, str], db: Session
) -> None:
    username = random_email()
    password = random_lower_string()
    user_in = UserCreate(email=username, password=password)
    user = crud.create_user(session=db, user_create=user_in)
    user_id = user.id
    r = client.delete(
        f"{settings.API_STR}/users/{user_id}",
        headers=superuser_token_headers,
    )
    assert r.status_code == 200
    deleted_user = r.json()
    assert deleted_user["message"] == "Usuario eliminado correctamente"
    result = db.exec(select(User).where(User.id == user_id)).first()
    assert result is None


def test_delete_user_cleans_mail_sources_and_chunks(
    client: TestClient, superuser_token_headers: dict[str, str], db: Session
) -> None:
    user = create_random_user(db)
    assert user.id is not None
    user_id = user.id
    mail = create_random_mail(db, user_id=user_id)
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
        f"{settings.API_STR}/users/{user_id}",
        headers=superuser_token_headers,
    )

    assert response.status_code == 200
    db.expire_all()
    assert db.get(User, user_id) is None
    assert db.get(Mail, mail_id) is None
    assert db.get(Source, source_id) is None
    assert db.exec(select(Chunk).where(Chunk.source_id == source_id)).all() == []


def test_delete_user_not_found(
    client: TestClient, superuser_token_headers: dict[str, str]
) -> None:
    r = client.delete(
        f"{settings.API_STR}/users/{uuid.uuid4()}",
        headers=superuser_token_headers,
    )
    assert r.status_code == 404
    assert r.json()["detail"] == "Usuario no encontrado"


def test_delete_user_current_super_user_error(
    client: TestClient, superuser_token_headers: dict[str, str], db: Session
) -> None:
    super_user = crud.get_user_by_email(session=db, email=settings.FIRST_SUPERUSER)
    assert super_user
    user_id = super_user.id

    r = client.delete(
        f"{settings.API_STR}/users/{user_id}",
        headers=superuser_token_headers,
    )
    assert r.status_code == 403
    assert r.json()["detail"] == "Los superusuarios no pueden eliminarse a sí mismos"


def test_delete_user_without_privileges(
    client: TestClient, normal_user_token_headers: dict[str, str], db: Session
) -> None:
    username = random_email()
    password = random_lower_string()
    user_in = UserCreate(email=username, password=password)
    user = crud.create_user(session=db, user_create=user_in)

    r = client.delete(
        f"{settings.API_STR}/users/{user.id}",
        headers=normal_user_token_headers,
    )
    assert r.status_code == 403
    assert r.json()["detail"] == "El usuario no tiene suficientes privilegios"

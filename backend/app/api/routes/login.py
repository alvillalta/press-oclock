from datetime import timedelta
from typing import Any

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException
from fastapi.security import OAuth2PasswordRequestForm

from app import crud
from app.api.deps import CurrentUser, SessionDep
from app.core import security
from app.core.config import settings
from app.models import Message, NewPassword, Token, UserPublic, UserUpdate
from app.utils import (
    generate_password_reset_token,
    generate_reset_password_email,
    send_email,
    verify_password_reset_token,
)

router = APIRouter(tags=["login"])


@router.post("/login/access-token")
def login_access_token(
    session: SessionDep, body: OAuth2PasswordRequestForm = Depends()
) -> Token:
    """
    JWT compatible token login, get an access token for future requests
    """
    user = crud.authenticate(
        session=session, email=body.username, password=body.password
    )
    if not user:
        raise HTTPException(status_code=400, detail="Email o contraseña incorrectos")
    elif not user.is_active:
        raise HTTPException(status_code=400, detail="Usuario inactivo")
    access_token_expires = timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)
    return Token(
        access_token=security.create_access_token(
            user.id, expires_delta=access_token_expires
        )
    )


@router.post("/login/test-token", response_model=UserPublic)
def test_token(current_user: CurrentUser) -> Any:
    """
    Test access token
    """
    return current_user


@router.post("/password-recovery/{email}")
def recover_password(
    email: str, session: SessionDep, background_tasks: BackgroundTasks
) -> Message:
    """
    Password Recovery
    """
    if not settings.emails_enabled:
        raise HTTPException(
            status_code=503, detail="El envío de correos no está configurado"
        )
    user = crud.get_user_by_email(session=session, email=email)

    # Primero responde y después envía el mail si el usuario existe
    if user:
        password_reset_token = generate_password_reset_token(email=email)
        email_data = generate_reset_password_email(
            email_to=user.email,
            token=password_reset_token,
        )
        # background_tasks sirve para ejecutar funciones después de enviar la respuesta al cliente: de otra forma las diferencias de tiempo delatarían qué emails existen
        background_tasks.add_task(
            send_email,  # No ejecuta la función, solo la apunta con sus argumentos
            email_to=user.email,
            subject=email_data.subject,
            html_content=email_data.html_content,
        )
    return Message(
        message="Si ese email está registrado, te hemos enviado un enlace para recuperar la contraseña"
    )


@router.post("/reset-password/")
def reset_password(session: SessionDep, body: NewPassword) -> Message:
    """
    Reset password
    """
    email = verify_password_reset_token(token=body.token)
    if not email:
        raise HTTPException(status_code=400, detail="Token no válido")
    user = crud.get_user_by_email(session=session, email=email)
    if not user:
        # Don't reveal that the user doesn't exist - use same error as invalid token
        raise HTTPException(status_code=400, detail="Token no válido")
    elif not user.is_active:
        raise HTTPException(status_code=400, detail="Usuario inactivo")
    user_in_update = UserUpdate(password=body.new_password)
    crud.update_user(
        session=session,
        db_user=user,
        user_in=user_in_update,
    )
    return Message(message="Contraseña actualizada correctamente")

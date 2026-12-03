from collections.abc import Generator
from typing import Annotated

import jwt
from fastapi import Depends, HTTPException, Query, status
from fastapi.security import APIKeyHeader, HTTPAuthorizationCredentials, HTTPBearer
from jwt.exceptions import InvalidTokenError
from pydantic import ValidationError
from sqlmodel import Session

from app.core import security
from app.core.config import settings
from app.core.db import engine
from app.models import TokenPayload, User

bearer_scheme = HTTPBearer()
api_key_header = APIKeyHeader(name="X-API-Key")


def get_db() -> Generator[Session]:
    with Session(engine) as session:
        yield session


SessionDep = Annotated[Session, Depends(get_db)]


MAX_PAGE_SIZE = 50  # Límite de resultados por página por petición del cliente

# Query indica que estos valores vienen de la query string de la URL (parámetros después de ?)
SkipParam = Annotated[int, Query(ge=0)] 
LimitParam = Annotated[int, Query(ge=1, le=MAX_PAGE_SIZE)]


def get_token(
    credentials: Annotated[HTTPAuthorizationCredentials, Depends(bearer_scheme)],
) -> str:
    return credentials.credentials


TokenDep = Annotated[str, Depends(get_token)]


def get_current_user(session: SessionDep, token: TokenDep) -> User:
    try:
        payload = jwt.decode(
            token, settings.SECRET_KEY, algorithms=[security.ALGORITHM]
        )
        token_data = TokenPayload(**payload)
    except InvalidTokenError, ValidationError:
        # El frontend cierra la sesión solo con el error 401
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="No se han podido validar las credenciales",
            headers={"WWW-Authenticate": "Bearer"},
        )
    user = session.get(User, token_data.sub)
    if not user:
        raise HTTPException(status_code=404, detail="Usuario no encontrado")
    if not user.is_active:
        raise HTTPException(status_code=400, detail="Usuario inactivo")
    return user


CurrentUser = Annotated[User, Depends(get_current_user)]


def get_current_active_superuser(current_user: CurrentUser) -> User:
    if not current_user.is_superuser:
        raise HTTPException(
            status_code=403, detail="El usuario no tiene suficientes privilegios"
        )
    return current_user


def verify_make_api_key(api_key: Annotated[str, Depends(api_key_header)]) -> str:
    if api_key != settings.MAKE_API_KEY:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Invalid API key",
        )
    return api_key


MakeApiKeyDep = Annotated[str, Depends(verify_make_api_key)]

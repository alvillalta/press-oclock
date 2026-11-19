"""Infraestructura común de los tests del backend.

Flujo de una ejecución:
1. Antes de importar app se fija TEST_ENV_FILE, así Settings lee tests/test.env y nunca el
   .env real. Las variables exportadas en la terminal siguen teniendo prioridad sobre él.
2. test_database (una vez por ejecución): aborta si la base no es local y acabada en _test o
   si no responde, aplica las migraciones, vacía las tablas y crea el superusuario.
3. db (una por test): sesión propia del test. La app abre otra en cada petición con get_db,
   por eso los tests hacen commit de sus datos y expire_all antes de leer lo que escribió.
4. block_external_clients (en todos los tests): bloquea OpenAI, TypeSafe, Supabase Storage y
   el envío de correo, y hace fallar el test si intentó usar alguno, aunque la app capturase
   el error.
5. client y las cabeceras de token se crean una vez por módulo.

Los fakes compartidos están en tests/utils/fakes.py. Los tests siguen la estructura de app/.
"""

import asyncio
import os
import subprocess
import sys
from collections.abc import Callable, Generator
from pathlib import Path
from typing import Any

BACKEND_DIRECTORY = Path(__file__).resolve().parents[1]

# Debe ejecutarse antes de importar app: settings y engine se crean durante la importación
os.environ["TEST_ENV_FILE"] = str(BACKEND_DIRECTORY / "tests" / "test.env")

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text
from sqlmodel import Session, SQLModel, delete

from app.core.config import settings
from app.core.db import engine, init_db
from app.main import app
from app.models import StorageCleanup
from tests.utils.database_guard import (
    ensure_database_is_reachable,
    ensure_test_database,
)
from tests.utils.fakes import no_sleep
from tests.utils.user import authentication_token_from_email
from tests.utils.utils import get_superuser_token_headers

# Se parchean donde la app las usa: parchear el módulo que las define no afectaría a quien ya las importó
EXTERNAL_CLIENT_ENTRY_POINTS = (
    "app.extraction.extraction.get_chat_model",
    "app.rag.embedding.get_embeddings_model",
    "app.rag.rag_agent.get_agent_model",
    "app.integrations.attachment_storage.get_supabase_storage_client",
    "app.integrations.typesafe_client.get_typesafe_classifier",
    "app.api.routes.login.send_email",
    "app.api.routes.users.send_email",
    "app.api.routes.utils.send_email",
)


def clear_database(session: Session) -> None:
    # Los metadatos incluyen todas las tablas de los modelos, así que una tabla nueva se vacía sin tocar esta lista.
    # alembic_version no forma parte de ellos y conserva la versión del esquema.
    table_names = ", ".join(
        f'"{table.name}"' for table in SQLModel.metadata.sorted_tables
    )
    # Session.exec no admite SQL en texto, así que se ejecuta sobre la conexión de la sesión
    session.connection().execute(
        text(f"TRUNCATE {table_names} RESTART IDENTITY CASCADE")
    )
    session.commit()


@pytest.fixture(scope="session", autouse=True)
def test_database() -> Generator[None]:
    ensure_test_database(engine.url)
    ensure_database_is_reachable(engine.url)
    # Un subproceso evita que fileConfig de Alembic desactive los loggers de los tests
    subprocess.run(
        [sys.executable, "-m", "alembic", "upgrade", "head"],
        cwd=BACKEND_DIRECTORY,
        check=True,
    )
    with Session(engine) as session:
        # También al principio, por si una ejecución interrumpida dejó datos en la base
        clear_database(session)
        init_db(session)
    yield
    with Session(engine) as session:
        clear_database(session)


@pytest.fixture
def db() -> Generator[Session]:
    # Una sesión por test: si un test la deja en estado de error, el siguiente no lo hereda
    with Session(engine) as session:
        yield session


@pytest.fixture(autouse=True)
def block_external_clients(monkeypatch: pytest.MonkeyPatch) -> Generator[None]:
    # Ningún test debe llegar a un proveedor real. El fallo se comprueba al terminar
    # porque parte de la app captura las excepciones (el triaje sigue aunque Jev falle).
    attempts: list[str] = []

    def blocked_factory(target: str) -> Callable[..., Any]:
        def factory(*_args: Any, **_kwargs: Any) -> Any:
            attempts.append(target)
            raise RuntimeError(f"Real external client blocked in tests: {target}")

        return factory

    for target in EXTERNAL_CLIENT_ENTRY_POINTS:
        monkeypatch.setattr(target, blocked_factory(target))
    yield
    if attempts:
        pytest.fail(
            "The test tried to use real external services, replace them with a fake: "
            + ", ".join(sorted(set(attempts)))
        )


@pytest.fixture
def empty_storage_cleanup_queue(db: Session) -> Generator[None]:
    # Las rutas de borrado procesan esta cola: un registro que sobre de un test llegaría al siguiente
    db.exec(delete(StorageCleanup))
    db.commit()
    yield
    db.rollback()
    db.exec(delete(StorageCleanup))
    db.commit()


@pytest.fixture
def no_retry_wait(monkeypatch: pytest.MonkeyPatch) -> None:
    # Los servicios llaman a asyncio.sleep a través del módulo asyncio, así que el parche
    # afecta a asyncio.sleep en todo el proceso mientras dura el test
    monkeypatch.setattr(asyncio, "sleep", no_sleep)


@pytest.fixture(scope="module")
def client() -> Generator[TestClient]:
    with TestClient(app) as c:
        yield c


@pytest.fixture(scope="module")
def superuser_token_headers(client: TestClient) -> dict[str, str]:
    return get_superuser_token_headers(client)


@pytest.fixture(scope="module")
def normal_user_token_headers(client: TestClient) -> dict[str, str]:
    # Sesión propia: db tiene scope de función y no puede usarse desde un fixture de módulo
    with Session(engine) as session:
        return authentication_token_from_email(
            client=client, email=settings.EMAIL_TEST_USER, db=session
        )

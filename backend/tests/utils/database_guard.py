import pytest
from sqlalchemy import URL, create_engine
from sqlalchemy.exc import OperationalError

LOCAL_DATABASE_HOSTS = {"localhost", "127.0.0.1"}
TEST_DATABASE_SUFFIX = "_test"
START_TEST_DATABASE_COMMAND = "docker compose -f compose.test.yml up -d --wait"
# Sin límite, psycopg reintenta indefinidamente en Windows cuando el puerto rechaza la conexión
CONNECT_TIMEOUT_SECONDS = 5


def ensure_test_database(url: URL) -> None:
    database_name = url.database or ""
    is_local_host = url.host in LOCAL_DATABASE_HOSTS
    if is_local_host and database_name.endswith(TEST_DATABASE_SUFFIX):
        return
    pytest.exit(
        "Tests aborted: expected a local database ending in "
        f"'{TEST_DATABASE_SUFFIX}', got host={url.host!r} database={database_name!r}.",
        returncode=1,
    )


def ensure_database_is_reachable(url: URL) -> None:
    # Sin esta comprobación el primer error llegaría desde Alembic, sin decir cómo arrancar la base
    probe_engine = create_engine(
        url, connect_args={"connect_timeout": CONNECT_TIMEOUT_SECONDS}
    )
    try:
        with probe_engine.connect():
            return
    except OperationalError:
        pytest.exit(
            f"Tests aborted: cannot connect to the test database at "
            f"{url.host}:{url.port}/{url.database}. Start it from the repository "
            f"root with: {START_TEST_DATABASE_COMMAND}",
            returncode=1,
        )
    finally:
        probe_engine.dispose()

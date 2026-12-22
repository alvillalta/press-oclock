#! /usr/bin/env bash

# Prepara la base de pruebas para los tests e2e: Playwright lo lanza antes de arrancar el backend
set -e
set -x

# Mismo guard que los tests del backend: aborta antes de migrar si la base no es la local de pruebas
python -c "from app.core.db import engine; from tests.utils.database_guard import ensure_test_database, ensure_database_is_reachable; ensure_test_database(engine.url); ensure_database_is_reachable(engine.url)"

alembic upgrade head

python app/initial_data.py

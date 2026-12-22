#! /usr/bin/env bash

set -e
set -x

cd backend
# Siempre test.env y nunca el .env real: no necesita claves reales y fija ENVIRONMENT=local,
# así el cliente incluye PrivateService, que usan los tests e2e. La ruta es relativa a backend/
TEST_ENV_FILE=tests/test.env uv run python -c "import app.main; import json; print(json.dumps(app.main.app.openapi()))" > ../openapi.json
cd ..
mv openapi.json frontend/
bun run --filter frontend generate-client
bun run lint

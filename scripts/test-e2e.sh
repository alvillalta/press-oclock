#! /usr/bin/env sh

# Lanza los tests e2e contra la base de pruebas desechable y el MailCatcher de compose.test.yml.
# Comparten la base con los tests del backend: no ejecutar las dos suites a la vez
set -e
set -x

cd "$(dirname "$0")/.."
docker compose -f compose.test.yml --profile e2e up -d --wait
# Elimina la base de pruebas al terminar, también si los tests fallan
trap 'docker compose -f compose.test.yml --profile e2e down -v' EXIT
(cd frontend && bunx playwright test "$@")

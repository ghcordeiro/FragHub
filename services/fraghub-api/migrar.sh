#!/usr/bin/env bash
# Aplica as migrações do instalador (scripts/installer/database-baseline.sh, tabela schema_migrations) num
# MariaDB já provisionado, com as mesmas DB_* da API. Uso na imagem: ./migrar.sh (ex.: initContainer no k8s).
# Idempotente: migração já registrada é pulada.
set -euo pipefail
umask 077
cnf="$(mktemp)"
trap 'rm -f "$cnf"' EXIT
printf '[client]\nhost=%s\nport=%s\nuser=%s\npassword=%s\ndatabase=%s\n' \
  "$DB_HOST" "${DB_PORT:-3306}" "$DB_USER" "$DB_PASSWORD" "$DB_NAME" >"$cnf"
export LOG_FILE=/dev/null FRAGHUB_DB_NAME="$DB_NAME" FRAGHUB_DB_APP_DEFAULTS="$cnf"
# shellcheck source=/dev/null
source "$(dirname "$0")/installer/database-baseline.sh"
apply_migrations
verify_post_install

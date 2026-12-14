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

# Skins ligadas: tabelas wp_* do WeaponPaints no banco das skins (só CREATE TABLE IF NOT EXISTS, o mesmo schema que o
# plugin cria ao carregar). Assim o portal grava antes de qualquer servidor de jogo ter subido com o plugin.
if [[ "${FRAGHUB_ENABLE_SKINS:-0}" == "1" ]]; then
  printf '[client]\nhost=%s\nport=%s\nuser=%s\npassword=%s\ndatabase=%s\n' \
    "${SKINS_DB_HOST:-127.0.0.1}" "${SKINS_DB_PORT:-3306}" "${SKINS_DB_USER:-fraghub_skins}" \
    "${SKINS_DB_PASSWORD:?SKINS_DB_PASSWORD obrigatório com FRAGHUB_ENABLE_SKINS=1}" \
    "${SKINS_DB_NAME:-fraghub_skins}" >"$cnf"
  mariadb --defaults-extra-file="$cnf" <"$(dirname "$0")/installer/sql/plugins-cs2/001_weaponpaints.sql"
  echo "skins: tabelas wp_* conferidas em ${SKINS_DB_NAME:-fraghub_skins}"
fi

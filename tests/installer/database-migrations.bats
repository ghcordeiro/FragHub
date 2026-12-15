#!/usr/bin/env bats
# Migracoes do database-baseline contra um MariaDB descartavel.
#
# Precisa de um MariaDB acessivel (o CI sobe um service container). Sem ele, os testes sao pulados.
#   FRAGHUB_TEST_DB_HOST          host do MariaDB (obrigatorio para rodar)
#   FRAGHUB_TEST_DB_PORT          porta (padrao 3306)
#   FRAGHUB_TEST_DB_ROOT_PASSWORD senha do root
#
# Run:
#   FRAGHUB_TEST_DB_HOST=127.0.0.1 FRAGHUB_TEST_DB_ROOT_PASSWORD=root bats tests/installer/database-migrations.bats

REPO_DIR="$(cd "$(dirname "$BATS_TEST_FILENAME")/../.." && pwd)"
BASELINE="${REPO_DIR}/scripts/installer/database-baseline.sh"

setup() {
  [[ -n "${FRAGHUB_TEST_DB_HOST:-}" ]] || skip "FRAGHUB_TEST_DB_HOST nao definido (sem MariaDB de teste)"
  command -v mysql >/dev/null 2>&1 || skip "cliente mysql ausente"

  umask 077 # o cliente mysql ignora .cnf com permissao aberta
  TEST_DB="fraghub_mig_${BATS_TEST_NUMBER}_$$"
  ROOT_CNF="${BATS_TMPDIR}/root_${TEST_DB}.cnf"
  APP_CNF="${BATS_TMPDIR}/app_${TEST_DB}.cnf"
  printf '[client]\nhost=%s\nport=%s\nuser=root\npassword=%s\n' \
    "$FRAGHUB_TEST_DB_HOST" "${FRAGHUB_TEST_DB_PORT:-3306}" "${FRAGHUB_TEST_DB_ROOT_PASSWORD:-}" >"$ROOT_CNF"
  { cat "$ROOT_CNF"; printf 'database=%s\n' "$TEST_DB"; } >"$APP_CNF"

  mysql --defaults-extra-file="$ROOT_CNF" -e \
    "CREATE DATABASE \`${TEST_DB}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
}

teardown() {
  # Cada teste usa um banco com nome proprio; o MariaDB de teste e descartavel, entao nao ha DROP.
  rm -f "${ROOT_CNF:-}" "${APP_CNF:-}"
}

apply_migrations_baseline() {
  run bash -c "
    export LOG_FILE=/dev/null FRAGHUB_DB_NAME='${TEST_DB}' FRAGHUB_DB_APP_DEFAULTS='${APP_CNF}'
    source '${BASELINE}'
    apply_migrations
  "
}

sql() {
  mysql --defaults-extra-file="$APP_CNF" --batch --skip-column-names -e "$1"
}

column_exists() {
  [[ "$(sql "SELECT COUNT(*) FROM information_schema.columns WHERE table_schema='${TEST_DB}' AND table_name='$1' AND column_name='$2';")" == "1" ]]
}

assert_full_schema() {
  column_exists stats steam_id
  column_exists stats team
  column_exists stats rating_hltv
  column_exists stats kast_pct
  column_exists users hltv_rating
  column_exists users teamspeak_uid
  column_exists users avatar_url
  column_exists users shadow
  column_exists stats damage
  column_exists stats clutch_1v2
  column_exists matches round_history
  column_exists elo_history performance_change
  [ "$(sql "SELECT CHARACTER_MAXIMUM_LENGTH FROM information_schema.columns WHERE table_schema='${TEST_DB}' AND table_name='users' AND column_name='teamspeak_uid';")" == "255" ]
  column_exists queue_sessions match_format
  column_exists scrims state
  column_exists scrim_teams captain_id
}

@test "instalacao nova aplica 001 a 016, incluindo 011 antes de 012" {
  apply_migrations_baseline
  [ "$status" -eq 0 ]

  assert_full_schema
  [ "$(sql "SELECT GROUP_CONCAT(version ORDER BY version) FROM schema_migrations;")" == \
    "001,002,003,004,005,006,007,008,009,010,011,012,013,014,015,016" ]
  [ "$(sql "SELECT version FROM schema_migrations ORDER BY applied_at DESC, version DESC LIMIT 1;")" == "016" ]
}

@test "reexecutar o baseline num banco ja migrado nao faz nada" {
  apply_migrations_baseline
  [ "$status" -eq 0 ]

  apply_migrations_baseline
  [ "$status" -eq 0 ]
  [[ "$output" == *"Migracao 011 ja aplicada; pulando."* ]]
  [[ "$output" != *"Migracao aplicada"* ]]
  assert_full_schema
}

@test "banco com a 011 aplicada a mao (sem registro) aceita a 011 de novo" {
  apply_migrations_baseline
  [ "$status" -eq 0 ]
  # Simula a 011 rodada a mao: schema ja tem as colunas, mas schema_migrations nao sabe.
  sql "DELETE FROM schema_migrations WHERE version='011';"

  apply_migrations_baseline
  [ "$status" -eq 0 ]
  [ "$(sql "SELECT COUNT(*) FROM schema_migrations WHERE version='011';")" == "1" ]
  assert_full_schema
}

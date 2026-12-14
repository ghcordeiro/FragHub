#!/usr/bin/env bats
# Skins no portal: o .env da API aponta para o banco fraghub_skins (usuario proprio) so com
# FRAGHUB_ENABLE_SKINS=1, e o catalogo vem do data/ do pacote do WeaponPaints.
#
# Run: bats tests/installer/skins-portal.bats

REPO="$(cd "$(dirname "$BATS_TEST_FILENAME")/../.." && pwd)"

setup() {
  export LOG_FILE=/dev/null
  T="${BATS_TEST_TMPDIR:-$(mktemp -d "${BATS_TMPDIR:-/tmp}/fraghub-bats.XXXXXX")}"
  export HOME="${T}/home"
  mkdir -p "$HOME"
  export FRAGHUB_SKINS_CATALOG_DIR="${T}/catalog"
}

@test "api-setup: sem skins, o .env da API nao ganha nada de skins" {
  # shellcheck source=/dev/null
  source "${REPO}/scripts/installer/api-setup.sh"
  FRAGHUB_ENABLE_SKINS=0 FRAGHUB_SKINS_DB_PASSWORD=x run skins_env_lines
  [ "$status" -eq 0 ]
  [ -z "$output" ]
}

@test "api-setup: com skins, a API usa o banco e o usuario fraghub_skins" {
  # shellcheck source=/dev/null
  source "${REPO}/scripts/installer/api-setup.sh"
  FRAGHUB_ENABLE_SKINS=1 FRAGHUB_SKINS_DB_PASSWORD='s3nh@' run skins_env_lines
  [ "$status" -eq 0 ]
  [[ "$output" == *"FRAGHUB_ENABLE_SKINS=1"* ]]
  [[ "$output" == *"SKINS_DB_NAME=fraghub_skins"* ]]
  [[ "$output" == *"SKINS_DB_USER=fraghub_skins"* ]]
  [[ "$output" == *"SKINS_DB_PASSWORD=s3nh@"* ]]
  [[ "$output" == *"SKINS_CATALOG_PATH=${FRAGHUB_SKINS_CATALOG_DIR}"* ]]
  [[ "$output" != *"fraghub_app"* ]]
  [[ "$output" != *"fraghub_db"* ]]
}

@test "plugins-extended-cs2: publica so os catalogos en e pt-BR do data/ do WeaponPaints" {
  # shellcheck source=/dev/null
  source "${REPO}/scripts/installer/plugins-extended-cs2.sh"
  local css="${T}/css" f
  mkdir -p "${css}/plugins/WeaponPaints/data"
  for f in skins_en skins_pt-BR gloves_en agents_en music_en stickers_ru; do
    echo '[]' >"${css}/plugins/WeaponPaints/data/${f}.json"
  done
  run publish_skins_catalog "$css"
  [ "$status" -eq 0 ]
  [ -f "${FRAGHUB_SKINS_CATALOG_DIR}/skins_en.json" ]
  [ -f "${FRAGHUB_SKINS_CATALOG_DIR}/skins_pt-BR.json" ]
  [ -f "${FRAGHUB_SKINS_CATALOG_DIR}/music_en.json" ]
  [ ! -f "${FRAGHUB_SKINS_CATALOG_DIR}/stickers_ru.json" ]
}

@test "plugins-extended-cs2: falha claro se o pacote nao trouxer o catalogo" {
  # shellcheck source=/dev/null
  source "${REPO}/scripts/installer/plugins-extended-cs2.sh"
  mkdir -p "${T}/css/plugins/WeaponPaints"
  run publish_skins_catalog "${T}/css"
  [ "$status" -ne 0 ]
}

@test "portal-setup: o build recebe a flag de skins" {
  grep -q 'VITE_ENABLE_SKINS="${FRAGHUB_ENABLE_SKINS:-0}" npm run build' "${REPO}/scripts/installer/portal-setup.sh"
}

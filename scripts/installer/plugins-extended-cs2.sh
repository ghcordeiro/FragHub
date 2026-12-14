#!/usr/bin/env bash

set -o errexit
set -o nounset
set -o pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=logging.sh
source "${SCRIPT_DIR}/logging.sh"
# shellcheck source=lib/cs2-extended-download.sh
source "${SCRIPT_DIR}/lib/cs2-extended-download.sh"
# shellcheck source=lib/lgsm-paths.sh
source "${SCRIPT_DIR}/lib/lgsm-paths.sh"
# shellcheck source=lib/plugin-lock.sh
source "${SCRIPT_DIR}/lib/plugin-lock.sh"
# shellcheck source=lib/cs2-server-config.sh
source "${SCRIPT_DIR}/lib/cs2-server-config.sh"

INPUT_DIR="${FRAGHUB_INPUT_DIR:-${HOME}/.fraghub/installer}"
EFFECTIVE_FILE="${FRAGHUB_EFFECTIVE_ENV:-${INPUT_DIR}/effective.env}"
PLUGINS_CS2_MARKER="${FRAGHUB_PLUGINS_CS2_MARKER:-${INPUT_DIR}/plugins-cs2.done}"
DATABASE_BASELINE_MARKER="${FRAGHUB_DATABASE_BASELINE_MARKER:-${INPUT_DIR}/database-baseline.done}"
PLUGINS_EXTENDED_CS2_MARKER="${FRAGHUB_PLUGINS_EXTENDED_CS2_MARKER:-${INPUT_DIR}/plugins-extended-cs2.done}"

FRAGHUB_GAME_ROOT="${FRAGHUB_GAME_ROOT:-${HOME}/fraghub/games}"
FRAGHUB_LINUXGSM_DIR="${FRAGHUB_LINUXGSM_DIR:-${HOME}/fraghub/linuxgsm}"
FRAGHUB_CS2_INSTANCE="${FRAGHUB_CS2_INSTANCE:-cs2server}"
FRAGHUB_INSTALL_USER="${FRAGHUB_INSTALL_USER:-$(id -un)}"
CS2_PLUGIN_ROOT="${FRAGHUB_CS2_PLUGIN_ROOT:-${FRAGHUB_GAME_ROOT}/cs2/plugins}"
FRAGHUB_DEMOS_CS2_DIR="${FRAGHUB_DEMOS_CS2_DIR:-/opt/fraghub/demos/cs2}"
FRAGHUB_STATE_DIR="${FRAGHUB_STATE_DIR:-/opt/fraghub/state}"
FRAGHUB_MATCHZY_HOOK_FILE="${FRAGHUB_MATCHZY_HOOK_FILE:-${FRAGHUB_STATE_DIR}/matchzy-on-match-end.cfg}"
FRAGHUB_CS2_MANIFEST="${FRAGHUB_CS2_MANIFEST:-${FRAGHUB_STATE_DIR}/plugins-cs2.json}"
FRAGHUB_SKINS_CATALOG_DIR="${FRAGHUB_SKINS_CATALOG_DIR:-${FRAGHUB_STATE_DIR}/skins-catalog}"
FRAGHUB_DB_APP_DEFAULTS="${FRAGHUB_DB_APP_DEFAULTS:-${INPUT_DIR}/mysql-app.cnf}"
FRAGHUB_DB_SKINS_DEFAULTS="${FRAGHUB_DB_SKINS_DEFAULTS:-${INPUT_DIR}/mysql-skins.cnf}"
FRAGHUB_DB_NAME="${FRAGHUB_DB_NAME:-fraghub_db}"
FRAGHUB_SKINS_DB_NAME="${FRAGHUB_SKINS_DB_NAME:-fraghub_skins}"
FRAGHUB_SKINS_DB_USER="${FRAGHUB_SKINS_DB_USER:-fraghub_skins}"

SQL_SIMPLEADMIN="${SCRIPT_DIR}/sql/plugins-cs2/001_simpleadmin.sql"
SQL_WEAPONPAINTS="${SCRIPT_DIR}/sql/plugins-cs2/001_weaponpaints.sql"

fail() {
  fraghub_fail_actionable "$1" "FRAGHUB_ENABLE_GAME_STACK=1 bash scripts/installer/plugins-extended-cs2.sh"
  exit 1
}

load_effective_env() {
  [[ -f "$EFFECTIVE_FILE" ]] || fail "Ficheiro efetivo em falta: ${EFFECTIVE_FILE}."
  set -a
  # shellcheck source=/dev/null
  source "$EFFECTIVE_FILE"
  set +a
  [[ -n "${FRAGHUB_DB_PASSWORD:-}" ]] || fail "FRAGHUB_DB_PASSWORD nao definido."
}

skins_enabled() {
  [[ "${FRAGHUB_ENABLE_SKINS:-0}" == "1" ]]
}

mysql_app_exec() {
  local sql="$1"
  mysql --defaults-extra-file="$FRAGHUB_DB_APP_DEFAULTS" --batch --skip-column-names -e "$sql"
}

mysql_app_exec_file() {
  local file_path="$1"
  mysql --defaults-extra-file="$FRAGHUB_DB_APP_DEFAULTS" "$FRAGHUB_DB_NAME" <"$file_path"
}

require_preconditions() {
  [[ -f "$PLUGINS_CS2_MARKER" ]] || fail "Dependencia ausente: plugins-cs2 baseline nao concluido."
  [[ -f "$DATABASE_BASELINE_MARKER" ]] || fail "Dependencia ausente: database-baseline nao concluido."
  [[ -f "${CS2_PLUGIN_ROOT}/metamod/.installed" ]] || fail "MetaMod CS2 nao detectado."
  [[ -f "${CS2_PLUGIN_ROOT}/counterstrikesharp/.installed" ]] || fail "CounterStrikeSharp nao detectado."
  [[ -f "${CS2_PLUGIN_ROOT}/matchzy/.installed" ]] || fail "MatchZy nao detectado."
  command -v mysql >/dev/null 2>&1 || fail "mysql client nao encontrado."
  command -v curl >/dev/null 2>&1 || fail "curl nao encontrado."
  command -v python3 >/dev/null 2>&1 || fail "python3 e necessario para as configs JSON."
  command -v unzip >/dev/null 2>&1 || fail "unzip e necessario para extrair plugins CS2."
  command -v sha256sum >/dev/null 2>&1 || fail "sha256sum nao encontrado."

  local free_mb
  free_mb="$(df -Pm "${FRAGHUB_GAME_ROOT}" | awk 'NR==2 {print $4}')"
  [[ "${free_mb:-0}" =~ ^[0-9]+$ ]] || fail "Nao foi possivel validar espaco em disco."
  ((free_mb >= 3072)) || fail "Espaco insuficiente para plugins+demos (${free_mb}MB, minimo: 3072MB)."
  if [[ "${FRAGHUB_CS2_SKIP_GITHUB_DOWNLOAD:-0}" != "1" ]]; then
    # Accept 403 (rate-limited but reachable); only fail on timeout/DNS (code 000).
    local gh_http
    gh_http="$(curl -sSIL -o /dev/null -w '%{http_code}' --max-time 10 https://github.com 2>/dev/null || true)"
    [[ "${gh_http}" == "000" ]] && fail "Sem conectividade com GitHub releases (timeout/DNS)."
  fi
  mysql_app_exec "SELECT 1;" >/dev/null || fail "Conexao ao banco via fraghub_app falhou."
  fraghub_lgsm_game_csgo_dir >/dev/null ||
    fail "Diretorio game/csgo do servidor nao encontrado (tentou-se \${LGSM}/\${FRAGHUB_CS2_INSTANCE}/serverfiles/game/csgo e \${LGSM}/serverfiles/game/csgo). Conclua game_bootstrap ou defina FRAGHUB_LGSM_GAME_CSGO_ROOT."
}

fraghub_chown_game_tree() {
  local tree="$1"
  [[ -d "$tree" ]] || return 0
  chown -R "${FRAGHUB_INSTALL_USER}:${FRAGHUB_INSTALL_USER}" "$tree" 2>/dev/null || true
}

install_locked() {
  local name="$1" dst="$2"
  fraghub_plugin_install "$name" "$dst" || fail "Falha ao instalar ${name} (ver ${FRAGHUB_PLUGINS_LOCK})."
}

lock_version() {
  local entry
  if [[ "${FRAGHUB_PLUGINS_CHANNEL:-lock}" == "latest" ]]; then
    printf 'latest'
    return 0
  fi
  entry="$(fraghub_lock_entry "$1")" || entry="unknown"
  printf '%s' "${entry%% *}"
}

write_config_if_missing() {
  local path="$1"
  local content="$2"
  if [[ -f "$path" ]]; then
    fraghub_log "INFO" "Configuracao existente preservada: ${path}"
    return 0
  fi
  mkdir -p "$(dirname "$path")"
  umask 077
  printf '%s\n' "$content" >"$path"
  chmod 600 "$path"
}

ensure_schema_migration() {
  local version="$1"
  local description="$2"
  local sql_file="$3"
  local count

  count="$(mysql_app_exec "SELECT COUNT(*) FROM schema_migrations WHERE version='${version}';")"
  if [[ "$count" == "1" ]]; then
    fraghub_log "INFO" "Schema ${version} ja registrado; pulando."
    return 0
  fi

  [[ -f "$sql_file" ]] || fail "SQL de plugin ausente: ${sql_file}"
  mysql_app_exec_file "$sql_file" || fail "Falha ao aplicar schema ${version}."
  mysql_app_exec "INSERT INTO schema_migrations (version, applied_at, description) VALUES ('${version}', NOW(), '${description}');"
}

# Banco proprio para o WeaponPaints: o usuario fraghub_skins nao enxerga as tabelas da API.
provision_skins_db() {
  [[ -n "${FRAGHUB_SKINS_DB_PASSWORD:-}" ]] || fail "FRAGHUB_SKINS_DB_PASSWORD nao definido (rode secrets.sh de novo)."
  command -v sudo >/dev/null 2>&1 || fail "sudo necessario para criar o banco ${FRAGHUB_SKINS_DB_NAME}."
  fraghub_sudo_noninteractive_ok || fail "sudo sem password nao disponivel para criar o banco de skins."
  local root=(sudo mysql --protocol=socket --batch --skip-column-names -e)
  local who="'${FRAGHUB_SKINS_DB_USER}'@'127.0.0.1'"
  "${root[@]}" "CREATE DATABASE IF NOT EXISTS \`${FRAGHUB_SKINS_DB_NAME}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci;"
  "${root[@]}" "CREATE USER IF NOT EXISTS ${who} IDENTIFIED BY '${FRAGHUB_SKINS_DB_PASSWORD}';"
  "${root[@]}" "ALTER USER ${who} IDENTIFIED BY '${FRAGHUB_SKINS_DB_PASSWORD}';"
  "${root[@]}" "GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, INDEX, ALTER ON \`${FRAGHUB_SKINS_DB_NAME}\`.* TO ${who};"
  "${root[@]}" "FLUSH PRIVILEGES;"
  (
    umask 077
    printf '[client]\nhost=127.0.0.1\nuser=%s\npassword=%s\n' "$FRAGHUB_SKINS_DB_USER" "$FRAGHUB_SKINS_DB_PASSWORD" >"$FRAGHUB_DB_SKINS_DEFAULTS"
  )
  # O SQL so tem CREATE TABLE IF NOT EXISTS: pode rodar de novo.
  mysql --defaults-extra-file="$FRAGHUB_DB_SKINS_DEFAULTS" "$FRAGHUB_SKINS_DB_NAME" <"$SQL_WEAPONPAINTS" ||
    fail "Falha ao aplicar ${SQL_WEAPONPAINTS} em ${FRAGHUB_SKINS_DB_NAME}."
  fraghub_log "INFO" "Banco ${FRAGHUB_SKINS_DB_NAME} pronto (usuario ${FRAGHUB_SKINS_DB_USER})."
}

write_weaponpaints_config() {
  local path="$1"
  mkdir -p "$(dirname "$path")"
  (
    umask 077
    WP_PW="$FRAGHUB_SKINS_DB_PASSWORD" WP_DB="$FRAGHUB_SKINS_DB_NAME" WP_USER="$FRAGHUB_SKINS_DB_USER" python3 -c '
import json, os
print(json.dumps({
    "ConfigVersion": 10,
    "SkinsLanguage": "pt-BR",
    "DatabaseHost": "127.0.0.1",
    "DatabasePort": 3306,
    "DatabaseUser": os.environ["WP_USER"],
    "DatabasePassword": os.environ["WP_PW"],
    "DatabaseName": os.environ["WP_DB"],
    "CmdRefreshCooldownSeconds": 3,
    "Website": "",
    "MenuType": "selectable",
}, indent=2))' >"$path"
  )
  chmod 600 "$path"
}

# O portal le o catalogo (skins_en.json etc.) do mesmo pacote que o servidor usa: nada copiado no
# repo e sempre na versao do versions.lock. So en e pt-BR (o data/ inteiro tem ~70 MB em 28 linguas).
publish_skins_catalog() {
  local src="$1/plugins/WeaponPaints/data"
  [[ -f "${src}/skins_en.json" ]] || fail "Catalogo do WeaponPaints ausente em ${src}."
  mkdir -p "$FRAGHUB_SKINS_CATALOG_DIR"
  cp "$src"/*_en.json "$FRAGHUB_SKINS_CATALOG_DIR"/
  cp "$src"/*_pt-BR.json "$FRAGHUB_SKINS_CATALOG_DIR"/ 2>/dev/null || true
  chmod -R a+rX "$FRAGHUB_SKINS_CATALOG_DIR"
}

# Sem skins: o WeaponPaints de uma instalacao anterior vai para plugins/disabled (a CSS ignora essa pasta).
disable_weaponpaints() {
  local css="$1"
  local wp="${css}/plugins/WeaponPaints" off="${css}/plugins/disabled/WeaponPaints"
  [[ -d "$wp" ]] || return 0
  mkdir -p "${css}/plugins/disabled"
  # A copia em disabled/ e so o conteudo do pacote; pode ser trocada.
  if [[ -d "$off" ]]; then rm -r -- "$off"; fi
  mv "$wp" "$off"
  fraghub_log "INFO" "Skins desligadas: WeaponPaints movido para plugins/disabled."
}

# WeaponPaints requer que o seu weaponpaints.json exista em gamedata/ E que as
# suas assinaturas estejam mergeadas no gamedata.json principal (CSS <v300 nao
# carrega gamedata de plugins automaticamente).
configure_weaponpaints_gamedata() {
  local dst="$1"
  local gamedata_dir="${dst}/addons/counterstrikesharp/gamedata"
  local gamedata_json="${gamedata_dir}/gamedata.json"
  # build-484+ ja traz addons/counterstrikesharp/gamedata/weaponpaints.json; builds antigos traziam dentro do plugin.
  local wp_gamedata="${dst}/addons/counterstrikesharp/plugins/WeaponPaints/gamedata/weaponpaints.json"
  if [[ -f "$wp_gamedata" ]]; then
    mkdir -p "$gamedata_dir"
    cp -f "$wp_gamedata" "${gamedata_dir}/weaponpaints.json"
  fi
  wp_gamedata="${gamedata_dir}/weaponpaints.json"
  [[ -f "$wp_gamedata" ]] || {
    fraghub_log "WARN" "weaponpaints.json nao encontrado no pacote; a saltar."
    return 0
  }

  # Merge das assinaturas no gamedata.json principal
  [[ -f "$gamedata_json" ]] || {
    fraghub_log "WARN" "gamedata.json nao encontrado; a saltar merge."
    return 0
  }
  python3 - "$gamedata_json" "$wp_gamedata" <<'PYEOF'
import json, sys, shutil
gamedata_path, wp_path = sys.argv[1], sys.argv[2]
shutil.copy2(gamedata_path, gamedata_path + ".bak")
with open(gamedata_path) as f:
    gamedata = json.load(f)
with open(wp_path) as f:
    wp_gamedata = json.load(f)
added = [k for k in wp_gamedata if k not in gamedata]
gamedata.update(wp_gamedata)
with open(gamedata_path, "w") as f:
    json.dump(gamedata, f, indent=2)
if added:
    print(f"[WeaponPaints] Adicionadas {len(added)} entradas ao gamedata.json: {', '.join(added)}")
else:
    print("[WeaponPaints] gamedata.json ja estava atualizado.")
PYEOF
  fraghub_log "INFO" "Merge gamedata WeaponPaints concluido."
}

configure_demo_recorder() {
  local owner_user
  owner_user="${FRAGHUB_INSTALL_USER:-$(id -un)}"
  # Dirs may already exist from initial install (e.g. during plugin recovery).
  # Only run privileged mkdir/chown when they are absent.
  if [[ ! -d "$FRAGHUB_DEMOS_CS2_DIR" ]] || [[ ! -d "$FRAGHUB_STATE_DIR" ]]; then
    command -v sudo >/dev/null 2>&1 || fail "sudo necessario para provisionar diretorios em /opt."
    fraghub_sudo_noninteractive_ok || fail "sudo sem password nao disponivel. Execute sudo -v ou defina FRAGHUB_SUDO_PASSWORD (ambientes controlados)."
    sudo mkdir -p "$FRAGHUB_DEMOS_CS2_DIR"
    sudo mkdir -p "$FRAGHUB_STATE_DIR"
    sudo chown -R "$owner_user":"$owner_user" "$FRAGHUB_DEMOS_CS2_DIR" "$FRAGHUB_STATE_DIR"
    sudo chmod 750 "$FRAGHUB_DEMOS_CS2_DIR"
  fi

  cat >"$FRAGHUB_MATCHZY_HOOK_FILE" <<EOF
# MatchZy demo hook (FragHub)
# Nao gravar demos para estados diferentes de finished/abandoned.
on_match_end_if_status=finished,abandoned
demo_autorecord=1
demo_output_dir=${FRAGHUB_DEMOS_CS2_DIR}
EOF
  chmod 600 "$FRAGHUB_MATCHZY_HOOK_FILE"
}

write_manifest() {
  local name entries=()
  local names=(simpleadmin)
  if skins_enabled; then names+=(anybaselib playersettings menumanager weaponpaints); fi
  for name in "${names[@]}"; do
    entries+=("{\"name\":\"${name}\",\"version\":\"$(lock_version "$name")\"}")
  done
  mkdir -p "$(dirname "$FRAGHUB_CS2_MANIFEST")"
  local joined
  joined="$(
    IFS=,
    printf '%s' "${entries[*]}"
  )"
  cat >"$FRAGHUB_CS2_MANIFEST" <<EOF
{
  "generated_at": "$(date -Iseconds)",
  "skins": ${FRAGHUB_ENABLE_SKINS:-0},
  "plugins": [${joined}]
}
EOF
  chmod 600 "$FRAGHUB_CS2_MANIFEST"
}

follow_guidelines_is() {
  python3 -c '
import json, sys
d = json.load(open(sys.argv[1]))
sys.exit(0 if d.get("FollowCS2ServerGuidelines") is (sys.argv[2] == "true") else 1)
' "$1" "$2"
}

verify_installation() {
  local dst
  dst="$(fraghub_lgsm_game_csgo_dir)" || fail "game/csgo do LGSM nao encontrado."
  local css="${dst}/addons/counterstrikesharp"
  local core_json="${css}/configs/core.json"

  [[ -f "${css}/plugins/CS2-SimpleAdmin/CS2-SimpleAdmin.dll" ]] ||
    fail "CS2-SimpleAdmin.dll ausente em plugins/CS2-SimpleAdmin/."
  [[ -f "${css}/configs/plugins/CS2-SimpleAdmin/CS2-SimpleAdmin.json" ]] ||
    fail "Config CS2-SimpleAdmin ausente."
  [[ -d "$FRAGHUB_DEMOS_CS2_DIR" ]] || fail "Diretorio de demos ausente."
  [[ -f "$FRAGHUB_CS2_MANIFEST" ]] || fail "Manifesto CS2 ausente."

  local count
  count="$(mysql_app_exec "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema='${FRAGHUB_DB_NAME}' AND table_name IN ('sa_admins','sa_bans');")"
  [[ "$count" == "2" ]] || fail "Tabelas do CS2-SimpleAdmin incompletas (esperadas: sa_admins, sa_bans)."

  if ! skins_enabled; then
    [[ ! -d "${css}/plugins/WeaponPaints" ]] || fail "Skins desligadas, mas WeaponPaints continua em plugins/."
    follow_guidelines_is "$core_json" true || fail "Skins desligadas, mas FollowCS2ServerGuidelines nao e true em core.json."
    return 0
  fi

  # Dependencias do WeaponPaints
  [[ -f "${css}/shared/AnyBaseLib/AnyBaseLib.dll" ]] ||
    fail "AnyBaseLib.dll ausente em shared/AnyBaseLib/."
  [[ -f "${css}/plugins/PlayerSettings/PlayerSettings.dll" ]] ||
    fail "PlayerSettings.dll ausente em plugins/PlayerSettings/."
  [[ -f "${css}/plugins/MenuManagerCore/MenuManagerCore.dll" ]] ||
    fail "MenuManagerCore.dll ausente em plugins/MenuManagerCore/."
  [[ -f "${css}/plugins/WeaponPaints/WeaponPaints.dll" ]] ||
    fail "WeaponPaints.dll ausente em plugins/WeaponPaints/."
  [[ -f "${css}/configs/plugins/WeaponPaints/WeaponPaints.json" ]] ||
    fail "Config WeaponPaints ausente."
  [[ -f "${css}/gamedata/weaponpaints.json" ]] ||
    fail "weaponpaints.json ausente em gamedata/."
  follow_guidelines_is "$core_json" false || fail "Skins ligadas, mas FollowCS2ServerGuidelines nao e false em core.json."

  count="$(mysql --defaults-extra-file="$FRAGHUB_DB_SKINS_DEFAULTS" --batch --skip-column-names -e "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema='${FRAGHUB_SKINS_DB_NAME}' AND table_name IN ('wp_player_skins','wp_player_knife','wp_player_gloves','wp_player_agents','wp_player_music','wp_player_pins');")"
  [[ "$count" == "6" ]] || fail "Tabelas do WeaponPaints incompletas em ${FRAGHUB_SKINS_DB_NAME} (esperadas 6)."
  [[ -f "${FRAGHUB_SKINS_CATALOG_DIR}/skins_en.json" ]] || fail "Catalogo de skins nao publicado em ${FRAGHUB_SKINS_CATALOG_DIR}."
}

run_plugins_extended_cs2() {
  load_effective_env
  require_preconditions
  fraghub_log "INFO" "Iniciando plugins estendidos CS2 (skins: ${FRAGHUB_ENABLE_SKINS:-0})."

  local dst css
  dst="$(fraghub_lgsm_game_csgo_dir)" || fail "game/csgo do LGSM nao encontrado."
  css="${dst}/addons/counterstrikesharp"

  # CS2-SimpleAdmin
  install_locked simpleadmin "$dst"
  write_config_if_missing "${css}/configs/plugins/CS2-SimpleAdmin/CS2-SimpleAdmin.json" "{
  \"host\": \"127.0.0.1\",
  \"database\": \"${FRAGHUB_DB_NAME}\",
  \"username\": \"fraghub_app\",
  \"password\": \"${FRAGHUB_DB_PASSWORD}\"
}"
  ensure_schema_migration "plgcs2_simpleadmin_001" "cs2 simpleadmin schema" "$SQL_SIMPLEADMIN"

  if skins_enabled; then
    fraghub_log "WARN" "Skins LIGADAS (FRAGHUB_ENABLE_SKINS=1): WeaponPaints viola as diretrizes da Valve e arrisca ban do GSLT."
    # Dependencias do WeaponPaints (ordem obrigatoria: AnyBaseLib -> PlayerSettings -> MenuManager)
    install_locked anybaselib "$dst"
    install_locked playersettings "$dst"
    install_locked menumanager "$dst"
    install_locked weaponpaints "$dst"
    provision_skins_db
    write_weaponpaints_config "${css}/configs/plugins/WeaponPaints/WeaponPaints.json"
    configure_weaponpaints_gamedata "$dst"
    # WeaponPaints usa APIs internas do CS2 (knife, gloves) que so funcionam sem a trava da Valve.
    fraghub_set_follow_guidelines "$css" false || fail "Falha ao gravar FollowCS2ServerGuidelines=false."
  else
    disable_weaponpaints "$css"
    fraghub_set_follow_guidelines "$css" true || fail "Falha ao gravar FollowCS2ServerGuidelines=true."
  fi

  configure_demo_recorder
  if skins_enabled; then publish_skins_catalog "$css"; fi
  write_manifest
  fraghub_chown_game_tree "$css"
  verify_installation

  mkdir -p "$INPUT_DIR"
  umask 077
  date -Iseconds >"$PLUGINS_EXTENDED_CS2_MARKER"
  chmod 600 "$PLUGINS_EXTENDED_CS2_MARKER" 2>/dev/null || true
  fraghub_log "INFO" "plugins-extended-cs2 concluido. Marcador: ${PLUGINS_EXTENDED_CS2_MARKER}"
}

if [[ "${BASH_SOURCE[0]}" == "${0}" ]]; then
  run_plugins_extended_cs2
fi

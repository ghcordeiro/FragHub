#!/usr/bin/env bats
# Testes da F2 do instalador: lock de plugins (sha256 + layouts de ZIP), server cfg, GSLT,
# webhook do MatchZy, FollowCS2ServerGuidelines, wizard e geração de segredos.
# Sem rede: os pacotes são ZIPs falsos servidos por file://.
#
# Run: bats tests/installer/game-config.bats

REPO="$(cd "$(dirname "$BATS_TEST_FILENAME")/../.." && pwd)"
LIB="${REPO}/scripts/installer/lib"

setup() {
  export LOG_FILE=/dev/null
  # bats do Ubuntu 22.04 (1.2) nao tem BATS_TEST_TMPDIR.
  T="${BATS_TEST_TMPDIR:-$(mktemp -d "${BATS_TMPDIR:-/tmp}/fraghub-bats.XXXXXX")}"
  export HOME="${T}/home"
  mkdir -p "$HOME"
  W="${T}/w"
  mkdir -p "$W"
}

# Cria um ZIP com os caminhos dados (relativos à raiz do ZIP).
make_zip() {
  local out="$1"
  shift
  local src="${W}/zipsrc-$RANDOM"
  mkdir -p "$src"
  local f
  for f in "$@"; do
    mkdir -p "$(dirname "${src}/${f}")"
    echo x >"${src}/${f}"
  done
  (cd "$src" && zip -qr "$out" .)
}

load_libs() {
  # shellcheck source=/dev/null
  source "${REPO}/scripts/installer/logging.sh"
  # shellcheck source=/dev/null
  source "${LIB}/plugin-lock.sh"
  # shellcheck source=/dev/null
  source "${LIB}/cs2-server-config.sh"
}

# ---------------------------------------------------------------------------
# Lock e extração
# ---------------------------------------------------------------------------

@test "versions.lock: toda linha tem 5 colunas, sha256 de 64 hex e URL de release" {
  # mawk (padrao no Ubuntu) nao suporta {64}; checa em bash.
  local name version group sha url
  while read -r name version group sha url; do
    [[ -z "$name" || "$name" == \#* ]] && continue
    [[ -n "$url" && "$url" != *" "* && "$sha" =~ ^[0-9a-f]{64}$ && "$url" =~ ^https://github\.com/.*/releases/download/ ]] || {
      echo "linha ruim: $name"
      return 1
    }
  done <"${REPO}/deploy/game-night/versions.lock"
}

@test "versions.lock: tem os plugins que o instalador pede" {
  load_libs
  for p in metamod counterstrikesharp matchzy simpleadmin anybaselib playersettings menumanager weaponpaints; do
    fraghub_lock_entry "$p" >/dev/null || { echo "faltou $p"; return 1; }
  done
}

@test "extract: WeaponPaints build-484+ (addons/ na raiz)" {
  load_libs
  make_zip "${W}/wp.zip" addons/counterstrikesharp/plugins/WeaponPaints/WeaponPaints.dll addons/counterstrikesharp/gamedata/weaponpaints.json
  fraghub_plugin_extract "${W}/wp.zip" "x/WeaponPaints.zip" "${W}/csgo"
  [ -f "${W}/csgo/addons/counterstrikesharp/plugins/WeaponPaints/WeaponPaints.dll" ]
  [ -f "${W}/csgo/addons/counterstrikesharp/gamedata/weaponpaints.json" ]
}

@test "extract: WeaponPaints antigo (WeaponPaints/ na raiz)" {
  load_libs
  make_zip "${W}/wp.zip" WeaponPaints/WeaponPaints.dll
  fraghub_plugin_extract "${W}/wp.zip" "x/WeaponPaints.zip" "${W}/csgo"
  [ -f "${W}/csgo/addons/counterstrikesharp/plugins/WeaponPaints/WeaponPaints.dll" ]
}

@test "extract: CS2-SimpleAdmin (counterstrikesharp/ na raiz) e MatchZy (cfg/)" {
  load_libs
  make_zip "${W}/sa.zip" counterstrikesharp/plugins/CS2-SimpleAdmin/CS2-SimpleAdmin.dll
  make_zip "${W}/mz.zip" addons/counterstrikesharp/plugins/MatchZy/MatchZy.dll cfg/MatchZy/config.cfg
  fraghub_plugin_extract "${W}/sa.zip" "x/a.zip" "${W}/csgo"
  fraghub_plugin_extract "${W}/mz.zip" "x/b.zip" "${W}/csgo"
  [ -f "${W}/csgo/addons/counterstrikesharp/plugins/CS2-SimpleAdmin/CS2-SimpleAdmin.dll" ]
  [ -f "${W}/csgo/addons/counterstrikesharp/plugins/MatchZy/MatchZy.dll" ]
  [ -f "${W}/csgo/cfg/MatchZy/config.cfg" ]
}

@test "extract: layout desconhecido falha" {
  load_libs
  make_zip "${W}/bad.zip" outra/coisa.dll
  run fraghub_plugin_extract "${W}/bad.zip" "x/bad.zip" "${W}/csgo"
  [ "$status" -ne 0 ]
}

@test "fetch: sha256 certo baixa e usa cache; sha256 errado falha e isola o arquivo" {
  load_libs
  make_zip "${W}/mz.zip" addons/counterstrikesharp/plugins/MatchZy/MatchZy.dll
  local sha
  sha="$(sha256sum "${W}/mz.zip" | cut -d' ' -f1)"
  export FRAGHUB_PLUGINS_LOCK="${W}/lock"
  export FRAGHUB_PLUGIN_CACHE="${W}/cache"
  printf 'matchzy 0.9.3 base %s file://%s/mz.zip\n' "$sha" "$W" >"$FRAGHUB_PLUGINS_LOCK"
  fraghub_plugin_install matchzy "${W}/csgo"
  [ "$FRAGHUB_PLUGIN_VERSION" = "0.9.3" ]
  [ -f "${W}/csgo/addons/counterstrikesharp/plugins/MatchZy/MatchZy.dll" ]
  [ -f "${W}/cache/${sha}" ]

  # Segunda vez sai do cache, mesmo sem a origem.
  mv "${W}/mz.zip" "${W}/mz.moved"
  fraghub_plugin_install matchzy "${W}/csgo2"
  [ -f "${W}/csgo2/addons/counterstrikesharp/plugins/MatchZy/MatchZy.dll" ]

  local wrong
  wrong="$(printf '0%.0s' {1..64})"
  printf 'matchzy 0.9.3 base %s file://%s/mz.moved\n' "$wrong" "$W" >"$FRAGHUB_PLUGINS_LOCK"
  run fraghub_plugin_install matchzy "${W}/csgo3"
  [ "$status" -ne 0 ]
  [ -f "${W}/cache/${wrong}.bad" ]
  [ ! -e "${W}/csgo3/addons" ]
}

@test "pre.sh da noite de jogo ignora o grupo extended" {
  run grep -n 'extended' "${REPO}/deploy/game-night/pre.sh"
  [ "$status" -eq 0 ]
  run grep -E '^\s*\*\) continue' "${REPO}/deploy/game-night/pre.sh"
  [ "$status" -eq 0 ]
}

@test "pre.sh: extrai CS2-SimpleAdmin em addons/ e grava a config com o MariaDB local" {
  local g="${W}/srv" pkgs="${W}/pkgs" lock="${W}/game-night.lock"
  mkdir -p "${g}/game/csgo" "$pkgs" "${W}/cfg/MatchZy"
  printf 'Game_LowViolence csgo_lv\n' >"${g}/game/csgo/gameinfo.gi"
  echo x >"${W}/cfg/MatchZy/config_override.cfg"
  # core.example.json precisa ser JSON válido (o pre.sh passa ele pelo jq).
  mkdir -p "${W}/css/addons/counterstrikesharp/configs"
  echo '{}' >"${W}/css/addons/counterstrikesharp/configs/core.example.json"
  (cd "${W}/css" && zip -qr "${pkgs}/css.zip" .)
  make_zip "${pkgs}/sa.zip" counterstrikesharp/plugins/CS2-SimpleAdmin/CS2-SimpleAdmin.dll
  printf 'counterstrikesharp 1 base %s file://%s/css.zip\nsimpleadmin b base %s file://%s/sa.zip\nx 1 extended %s file://%s/nao.zip\n' \
    "$(sha256sum "${pkgs}/css.zip" | cut -d' ' -f1)" "$pkgs" "$(sha256sum "${pkgs}/sa.zip" | cut -d' ' -f1)" "$pkgs" \
    "$(printf '0%.0s' {1..64})" "$pkgs" >"$lock"
  run env STEAMAPPDIR="$g" FRAGHUB_LOCK="$lock" FRAGHUB_CFG="${W}/cfg" FRAGHUB_ADMIN_DB_PASSWORD=Senha123 \
    bash "${REPO}/deploy/game-night/pre.sh"
  [ "$status" -eq 0 ]
  local css="${g}/game/csgo/addons/counterstrikesharp" cfg
  [ -f "${css}/plugins/CS2-SimpleAdmin/CS2-SimpleAdmin.dll" ]
  cfg="${css}/configs/plugins/CS2-SimpleAdmin/CS2-SimpleAdmin.json"
  [ "$(jq -r '.DatabaseConfig | .DatabaseType + " " + .DatabaseHost + " " + .DatabaseName + " " + .DatabasePassword' "$cfg")" = "MySQL mariadb fraghub_admin Senha123" ]
  [ "$(jq '.EnableMetrics or .EnableUpdateCheck' "$cfg")" = "false" ]
  [ "$(stat -c %a "$cfg" 2>/dev/null || stat -f %Lp "$cfg")" = "600" ]
  run env STEAMAPPDIR="$g" FRAGHUB_LOCK="$lock" FRAGHUB_CFG="${W}/cfg" bash "${REPO}/deploy/game-night/pre.sh"
  [ "$status" -ne 0 ]
}

@test "pre.sh: mantém o que o Plugin Config editou e põe o WeaponPaints no banco central" {
  local g="${W}/srv" pkgs="${W}/pkgs" lock="${W}/game-night.lock"
  mkdir -p "${g}/game/csgo" "$pkgs" "${W}/cfg/MatchZy"
  printf 'Game_LowViolence csgo_lv\n' >"${g}/game/csgo/gameinfo.gi"
  echo repo >"${W}/cfg/MatchZy/config_override.cfg"
  mkdir -p "${W}/css/addons/counterstrikesharp/configs"
  echo '{}' >"${W}/css/addons/counterstrikesharp/configs/core.example.json"
  (cd "${W}/css" && zip -qr "${pkgs}/css.zip" .)
  make_zip "${pkgs}/wp.zip" addons/counterstrikesharp/plugins/WeaponPaints/WeaponPaints.dll
  printf 'counterstrikesharp 1 base %s file://%s/css.zip\nweaponpaints b skins %s file://%s/wp.zip\n' \
    "$(sha256sum "${pkgs}/css.zip" | cut -d' ' -f1)" "$pkgs" "$(sha256sum "${pkgs}/wp.zip" | cut -d' ' -f1)" "$pkgs" >"$lock"
  local css="${g}/game/csgo/addons/counterstrikesharp" mz="${g}/game/csgo/cfg/MatchZy/config_override.cfg"
  local sa="${css}/configs/plugins/CS2-SimpleAdmin/CS2-SimpleAdmin.json" wp="${css}/configs/plugins/WeaponPaints/WeaponPaints.json"
  local roda=(env STEAMAPPDIR="$g" FRAGHUB_LOCK="$lock" FRAGHUB_CFG="${W}/cfg" FRAGHUB_ADMIN_DB_PASSWORD=Senha123
    FRAGHUB_PROFILES=skins FRAGHUB_SKINS_DB_PASSWORD=Skins123 FRAGHUB_SKINS_DB_HOST=10.0.0.193
    FRAGHUB_WEBHOOK_URL=https://portal.example/api/matches/webhook FRAGHUB_WEBHOOK_SECRET=abc123def
    bash "${REPO}/deploy/game-night/pre.sh")
  local wh="${g}/game/csgo/cfg/MatchZy/fraghub_webhook.cfg"
  run "${roda[@]}"
  [ "$status" -eq 0 ]
  [ "$(head -n1 "$mz")" = "repo" ]
  [ "$(grep -c '^exec MatchZy/fraghub_webhook.cfg$' "$mz")" = "1" ]
  grep -qx 'matchzy_remote_log_url "https://portal.example/api/matches/webhook"' "$wh"
  grep -qx 'matchzy_remote_log_header_key "x-fraghub-secret"' "$wh"
  grep -qx 'matchzy_remote_log_header_value "abc123def"' "$wh"
  [ "$(stat -c %a "$wh" 2>/dev/null || stat -f %Lp "$wh")" = "600" ]
  [ "$(jq -r '.DatabaseHost + ":" + (.DatabasePort|tostring) + " " + .DatabasePassword + " " + .MenuType' "$wp")" = "10.0.0.193:3306 Skins123 selectable" ]

  # Edições do portal: MatchZy com .portal (sem a linha do webhook), SimpleAdmin e WeaponPaints com chaves trocadas.
  echo portal >"$mz" && touch "${mz}.portal"
  jq '.Timezone = "UTC" | .DatabaseConfig.DatabasePassword = "x" | .EnableMetrics = true' "$sa" >"${W}/t" && mv "${W}/t" "$sa"
  jq '.MenuType = "dynamic" | .DatabaseHost = "mariadb"' "$wp" >"${W}/t" && mv "${W}/t" "$wp"
  run "${roda[@]}"
  [ "$status" -eq 0 ]
  [ "$(head -n1 "$mz")" = "portal" ]
  [ "$(grep -c '^exec MatchZy/fraghub_webhook.cfg$' "$mz")" = "1" ]
  # Boot de novo não duplica a linha.
  run "${roda[@]}"
  [ "$(grep -c '^exec MatchZy/fraghub_webhook.cfg$' "$mz")" = "1" ]
  [ "$(jq -r '.Timezone + " " + .DatabaseConfig.DatabasePassword + " " + (.EnableMetrics|tostring)' "$sa")" = "UTC Senha123 false" ]
  [ "$(jq -r '.MenuType + " " + .DatabaseHost' "$wp")" = "dynamic 10.0.0.193" ]

  run env STEAMAPPDIR="$g" FRAGHUB_LOCK="$lock" FRAGHUB_CFG="${W}/cfg" FRAGHUB_ADMIN_DB_PASSWORD=Senha123 \
    FRAGHUB_PROFILES=skins FRAGHUB_SKINS_DB_PASSWORD=Skins123 FRAGHUB_SKINS_DB_PORT=x bash "${REPO}/deploy/game-night/pre.sh"
  [ "$status" -ne 0 ]
}

# ---------------------------------------------------------------------------
# server cfg, GSLT, MatchZy
# ---------------------------------------------------------------------------

@test "server cfg: hostname, rcon, sv_password e modo 600" {
  load_libs
  fraghub_write_cs2_server_cfg "${W}/cfg/cs2server.cfg" "Noite FragHub" "rconSenha123" "amigos42" 10
  grep -qx 'hostname "Noite FragHub"' "${W}/cfg/cs2server.cfg"
  grep -qx 'rcon_password "rconSenha123"' "${W}/cfg/cs2server.cfg"
  grep -qx 'sv_password "amigos42"' "${W}/cfg/cs2server.cfg"
  grep -qx 'sv_visiblemaxplayers 10' "${W}/cfg/cs2server.cfg"
  [ "$(stat -c %a "${W}/cfg/cs2server.cfg")" = "600" ]
}

@test "server cfg: recusa aspas, ponto e virgula e RCON vazio" {
  load_libs
  run fraghub_write_cs2_server_cfg "${W}/a.cfg" 'x"; quit' "rcon12345" ""
  [ "$status" -ne 0 ]
  run fraghub_write_cs2_server_cfg "${W}/b.cfg" "x" "rc;on" ""
  [ "$status" -ne 0 ]
  run fraghub_write_cs2_server_cfg "${W}/c.cfg" "x" "" ""
  [ "$status" -ne 0 ]
  [ ! -e "${W}/a.cfg" ] && [ ! -e "${W}/b.cfg" ] && [ ! -e "${W}/c.cfg" ]
}

@test "gslt: grava no config do LinuxGSM, troca sem duplicar e preserva o resto" {
  load_libs
  local cfg="${W}/lgsm/config-lgsm/cs2server/cs2server.cfg"
  mkdir -p "$(dirname "$cfg")"
  printf 'maxplayers="12"\ngslt="VELHO"\n' >"$cfg"
  fraghub_write_lgsm_gslt "$cfg" "ABCDEF0123456789ABCDEF0123456789"
  fraghub_write_lgsm_gslt "$cfg" "ABCDEF0123456789ABCDEF0123456789"
  [ "$(grep -c '^gslt=' "$cfg")" -eq 1 ]
  grep -qx 'gslt="ABCDEF0123456789ABCDEF0123456789"' "$cfg"
  grep -qx 'maxplayers="12"' "$cfg"
  [ "$(stat -c %a "$cfg")" = "600" ]
  run fraghub_write_lgsm_gslt "$cfg" 'abc"; rm'
  [ "$status" -ne 0 ]
}

@test "matchzy: override da noite de jogo + webhook com header x-fraghub-secret" {
  load_libs
  local secret
  secret="$(printf 'a%.0s' {1..48})"
  fraghub_write_matchzy_override "${W}/cfg/MatchZy/config_override.cfg" \
    "${REPO}/deploy/game-night/cfg/MatchZy/config_override.cfg" \
    "http://127.0.0.1:3001/api/matches/webhook" "$secret"
  local f="${W}/cfg/MatchZy/config_override.cfg"
  grep -q '^matchzy_demo_recording_enabled true' "$f"
  grep -qx 'matchzy_remote_log_url "http://127.0.0.1:3001/api/matches/webhook"' "$f"
  grep -qx 'matchzy_remote_log_header_key "x-fraghub-secret"' "$f"
  grep -qx "matchzy_remote_log_header_value \"${secret}\"" "$f"
  run fraghub_write_matchzy_override "${W}/x.cfg" "${REPO}/deploy/game-night/cfg/MatchZy/config_override.cfg" "http://x" "curto"
  [ "$status" -ne 0 ]
}

@test "matchzy: knife_override chama o fraghub-voice com o webhook (voz por time)" {
  load_libs
  local secret f="${W}/cfg/MatchZy/knife_override.cfg"
  secret="$(printf 'b%.0s' {1..48})"
  fraghub_write_matchzy_knife_override "$f" "http://127.0.0.1:3001/api/matches/webhook" "$secret"
  grep -qx "fraghub_knife_start \"http://127.0.0.1:3001/api/matches/webhook\" \"${secret}\"" "$f"
  [ "$(stat -c %a "$f" 2>/dev/null || stat -f %Lp "$f")" = "600" ]
  grep -q 'AddCommand("fraghub_knife_start"' "${REPO}/plugins/cs2/fraghub-voice/src/Plugin.cs"
  grep -q "event === 'knife_start'" "${REPO}/services/fraghub-api/src/routes/matches.ts"
  run fraghub_write_matchzy_knife_override "${W}/y.cfg" "http://x" "curto"
  [ "$status" -ne 0 ]
}

@test "webhook: rota e header batem com a API" {
  grep -q "'/matches/webhook'" "${REPO}/services/fraghub-api/src/routes/matches.ts"
  grep -q "req.get('x-fraghub-secret')" "${REPO}/services/fraghub-api/src/routes/matches.ts"
  grep -q "app.use('/api', matchesRouter)" "${REPO}/services/fraghub-api/src/index.ts"
}

@test "core.json: FollowCS2ServerGuidelines true/false, criado do example se faltar" {
  load_libs
  local css="${W}/css"
  mkdir -p "${css}/configs"
  echo '{"PublicChatTrigger": ["!"], "FollowCS2ServerGuidelines": false}' >"${css}/configs/core.example.json"
  fraghub_set_follow_guidelines "$css" true
  python3 -c 'import json,sys; d=json.load(open(sys.argv[1])); assert d["FollowCS2ServerGuidelines"] is True and d["PublicChatTrigger"]==["!"]' "${css}/configs/core.json"
  fraghub_set_follow_guidelines "$css" false
  python3 -c 'import json,sys; assert json.load(open(sys.argv[1]))["FollowCS2ServerGuidelines"] is False' "${css}/configs/core.json"
  run fraghub_set_follow_guidelines "$css" talvez
  [ "$status" -ne 0 ]
}

# ---------------------------------------------------------------------------
# Wizard (modo não interativo) e segredos
# ---------------------------------------------------------------------------

base_env() {
  export FRAGHUB_INPUT_DIR="${W}/inst"
  export FRAGHUB_SERVER_HOSTNAME="FragHub" FRAGHUB_STEAM_WEB_API_KEY="12345678abc"
  export FRAGHUB_ADMIN_EMAIL="a@b.com" FRAGHUB_ADMIN_PASSWORD="Senha123"
}

@test "input: padrão sem servidor de jogo, skins e CS:GO desligados" {
  base_env
  FRAGHUB_NON_INTERACTIVE=1 bash "${REPO}/scripts/installer/input.sh"
  grep -qx 'export FRAGHUB_ENABLE_GAME_STACK=0' "${W}/inst/input.env"
  grep -qx 'export FRAGHUB_ENABLE_SKINS=0' "${W}/inst/input.env"
  grep -qx 'export FRAGHUB_ENABLE_CSGO=0' "${W}/inst/input.env"
}

@test "input: rejeita flag invalida, GSLT com simbolo e senha com aspas" {
  base_env
  run env FRAGHUB_NON_INTERACTIVE=1 FRAGHUB_ENABLE_SKINS=sim bash "${REPO}/scripts/installer/input.sh"
  [ "$status" -ne 0 ]
  run env FRAGHUB_NON_INTERACTIVE=1 FRAGHUB_GSLT='abc;def0123456789xx' bash "${REPO}/scripts/installer/input.sh"
  [ "$status" -ne 0 ]
  run env FRAGHUB_NON_INTERACTIVE=1 FRAGHUB_SERVER_PASSWORD='a"b' bash "${REPO}/scripts/installer/input.sh"
  [ "$status" -ne 0 ]
}

@test "input interativo: Enter nas perguntas de jogo deixa tudo desligado" {
  base_env
  # hostname, steam key, db, rcon, email, admin, dominio, discord, google id, google secret, jogo?
  printf 'FragHub\n12345678abc\n\n\na@b.com\nSenha123\n\n\n\n\n\n' | bash "${REPO}/scripts/installer/input.sh" >/dev/null
  grep -qx 'export FRAGHUB_ENABLE_GAME_STACK=0' "${W}/inst/input.env"
}

@test "input interativo: jogo sim, GSLT, senha, skins nao, csgo nao" {
  base_env
  printf 'FragHub\n12345678abc\n\n\na@b.com\nSenha123\n\n\n\n\ns\nABCDEF0123456789ABCDEF0123456789\namigos42\nn\n\n' |
    bash "${REPO}/scripts/installer/input.sh" >"${W}/out.txt"
  grep -qx 'export FRAGHUB_ENABLE_GAME_STACK=1' "${W}/inst/input.env"
  grep -qx 'export FRAGHUB_GSLT=ABCDEF0123456789ABCDEF0123456789' "${W}/inst/input.env"
  grep -qx 'export FRAGHUB_SERVER_PASSWORD=amigos42' "${W}/inst/input.env"
  grep -qx 'export FRAGHUB_ENABLE_SKINS=0' "${W}/inst/input.env"
  grep -q 'risco\|banido' "${W}/out.txt"
  ! grep -q 'ABCDEF0123456789ABCDEF0123456789' "${W}/out.txt"
}

@test "secrets: gera senha do servidor e webhook, e nao troca nada no re-run" {
  base_env
  FRAGHUB_NON_INTERACTIVE=1 FRAGHUB_ENABLE_GAME_STACK=1 FRAGHUB_ENABLE_SKINS=1 bash "${REPO}/scripts/installer/input.sh" >/dev/null
  bash "${REPO}/scripts/installer/secrets.sh" >/dev/null
  local first second
  first="$(bash -c 'source "$1"; printf "%s|%s|%s|%s|%s" "$FRAGHUB_DB_PASSWORD" "$FRAGHUB_RCON_PASSWORD" "$FRAGHUB_SERVER_PASSWORD" "$FRAGHUB_WEBHOOK_SECRET" "$FRAGHUB_SKINS_DB_PASSWORD"' _ "${W}/inst/effective.env")"
  [[ "$first" != *"||"* && "$first" != *"|" ]]
  bash -c 'source "$1"; [ ${#FRAGHUB_WEBHOOK_SECRET} -ge 32 ]' _ "${W}/inst/effective.env"
  bash "${REPO}/scripts/installer/secrets.sh" >/dev/null
  second="$(bash -c 'source "$1"; printf "%s|%s|%s|%s|%s" "$FRAGHUB_DB_PASSWORD" "$FRAGHUB_RCON_PASSWORD" "$FRAGHUB_SERVER_PASSWORD" "$FRAGHUB_WEBHOOK_SECRET" "$FRAGHUB_SKINS_DB_PASSWORD"' _ "${W}/inst/effective.env")"
  [ "$first" = "$second" ]
  [ "$(stat -c %a "${W}/inst/effective.env")" = "600" ]
}

@test "log: GSLT e senhas novas sao mascarados" {
  # shellcheck source=/dev/null
  source "${REPO}/scripts/installer/logging.sh"
  export FRAGHUB_GSLT="ABCDEF0123456789ABCDEF0123456789" FRAGHUB_SERVER_PASSWORD="amigos42" FRAGHUB_WEBHOOK_SECRET="segredo-do-webhook-bem-comprido-123"
  run fraghub_mask_secrets "gslt=${FRAGHUB_GSLT} pw=${FRAGHUB_SERVER_PASSWORD} wh=${FRAGHUB_WEBHOOK_SECRET}"
  [ "$output" = "gslt=<redacted> pw=<redacted> wh=<redacted>" ]
}

@test "pre.sh: webhook sem segredo zera a URL; segredo com aspas é recusado" {
  local g="${W}/srv" pkgs="${W}/pkgs" lock="${W}/game-night.lock"
  mkdir -p "${g}/game/csgo" "$pkgs" "${W}/cfg/MatchZy"
  printf 'Game_LowViolence csgo_lv\n' >"${g}/game/csgo/gameinfo.gi"
  echo repo >"${W}/cfg/MatchZy/config_override.cfg"
  mkdir -p "${W}/css/addons/counterstrikesharp/configs"
  echo '{}' >"${W}/css/addons/counterstrikesharp/configs/core.example.json"
  (cd "${W}/css" && zip -qr "${pkgs}/css.zip" .)
  printf 'counterstrikesharp 1 base %s file://%s/css.zip\n' "$(sha256sum "${pkgs}/css.zip" | cut -d' ' -f1)" "$pkgs" >"$lock"
  local wh="${g}/game/csgo/cfg/MatchZy/fraghub_webhook.cfg"
  local base=(env STEAMAPPDIR="$g" FRAGHUB_LOCK="$lock" FRAGHUB_CFG="${W}/cfg" FRAGHUB_ADMIN_DB_PASSWORD=Senha123)
  run "${base[@]}" bash "${REPO}/deploy/game-night/pre.sh"
  [ "$status" -eq 0 ]
  grep -qx 'matchzy_remote_log_url ""' "$wh"
  ! grep -q header_value "$wh"
  run "${base[@]}" FRAGHUB_WEBHOOK_URL=https://x/api FRAGHUB_WEBHOOK_SECRET='a"; quit' bash "${REPO}/deploy/game-night/pre.sh"
  [ "$status" -ne 0 ]
}

#!/usr/bin/env bash

set -o errexit
set -o nounset
set -o pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=logging.sh
source "${SCRIPT_DIR}/logging.sh"

INPUT_DIR="${FRAGHUB_INPUT_DIR:-${HOME}/.fraghub/installer}"
INPUT_FILE="${FRAGHUB_INPUT_FILE:-${INPUT_DIR}/input.env}"
EFFECTIVE_FILE="${FRAGHUB_EFFECTIVE_ENV:-${INPUT_DIR}/effective.env}"

is_blank() {
  [[ -z "${1//[[:space:]]/}" ]]
}

fail() {
  fraghub_fail_actionable "$1" "bash scripts/installer/install.sh"
  exit 1
}

fraghub_generate_password() {
  local len="${1:-24}"
  if command -v openssl >/dev/null 2>&1; then
    openssl rand -base64 32 | tr -d '\n=+/' | head -c "$len"
  else
    LC_ALL=C tr -dc 'A-Za-z0-9' </dev/urandom | head -c "$len"
  fi
}

load_input() {
  [[ -f "$INPUT_FILE" ]] || fail "Arquivo de input nao encontrado: ${INPUT_FILE}. Execute o wizard (input.sh) antes."
  # shellcheck disable=SC1090
  set -a
  # shellcheck source=/dev/null
  source "$INPUT_FILE"
  set +a
}

write_effective_env() {
  local hostname steam_key db_pass rcon_pass admin_email admin_pass domain discord google_id google_secret
  hostname="${FRAGHUB_SERVER_HOSTNAME:-}"
  steam_key="${FRAGHUB_STEAM_WEB_API_KEY:-}"
  db_pass="${FRAGHUB_DB_PASSWORD:-}"
  rcon_pass="${FRAGHUB_RCON_PASSWORD:-}"
  admin_email="${FRAGHUB_ADMIN_EMAIL:-}"
  admin_pass="${FRAGHUB_ADMIN_PASSWORD:-}"
  domain="${FRAGHUB_DOMAIN:-}"
  discord="${FRAGHUB_DISCORD_WEBHOOK:-}"
  google_id="${FRAGHUB_GOOGLE_CLIENT_ID:-}"
  google_secret="${FRAGHUB_GOOGLE_CLIENT_SECRET:-}"

  mkdir -p "$INPUT_DIR"
  umask 077
  {
    printf '# FragHub installer - configuracao efetiva (nao commitar)\n'
    printf 'export FRAGHUB_SERVER_HOSTNAME=%q\n' "$hostname"
    printf 'export FRAGHUB_STEAM_WEB_API_KEY=%q\n' "$steam_key"
    printf 'export FRAGHUB_DB_PASSWORD=%q\n' "$db_pass"
    printf 'export FRAGHUB_RCON_PASSWORD=%q\n' "$rcon_pass"
    printf 'export FRAGHUB_ADMIN_EMAIL=%q\n' "$admin_email"
    printf 'export FRAGHUB_ADMIN_PASSWORD=%q\n' "$admin_pass"
    printf 'export FRAGHUB_DOMAIN=%q\n' "$domain"
    printf 'export FRAGHUB_DISCORD_WEBHOOK=%q\n' "$discord"
    printf 'export FRAGHUB_GOOGLE_CLIENT_ID=%q\n' "$google_id"
    printf 'export FRAGHUB_GOOGLE_CLIENT_SECRET=%q\n' "$google_secret"
    printf 'export FRAGHUB_ENABLE_GAME_STACK=%q\n' "${FRAGHUB_ENABLE_GAME_STACK:-0}"
    printf 'export FRAGHUB_ENABLE_SKINS=%q\n' "${FRAGHUB_ENABLE_SKINS:-0}"
    printf 'export FRAGHUB_ENABLE_CSGO=%q\n' "${FRAGHUB_ENABLE_CSGO:-0}"
    printf 'export FRAGHUB_GSLT=%q\n' "${FRAGHUB_GSLT:-}"
    printf 'export FRAGHUB_SERVER_PASSWORD=%q\n' "${FRAGHUB_SERVER_PASSWORD:-}"
    printf 'export FRAGHUB_WEBHOOK_SECRET=%q\n' "${FRAGHUB_WEBHOOK_SECRET:-}"
    printf 'export FRAGHUB_SKINS_DB_PASSWORD=%q\n' "${FRAGHUB_SKINS_DB_PASSWORD:-}"
  } >"$EFFECTIVE_FILE"
  chmod 600 "$EFFECTIVE_FILE"
}

# Valor ja gravado no effective.env de uma execucao anterior (vazio se nao houver).
previous_effective() {
  [[ -f "$EFFECTIVE_FILE" ]] || return 0
  # shellcheck disable=SC1090
  (source "$EFFECTIVE_FILE" && printf '%s' "${!1:-}")
}

# Usa o valor do input; se vazio, reaproveita o gerado antes; se ainda vazio, gera.
# Assim rodar o installer de novo nao troca senhas que ja estao em uso (banco, RCON, webhook).
ensure_secret() {
  local var="$1" len="$2"
  if ! is_blank "${!var:-}"; then
    fraghub_log "INFO" "${var} fornecida pelo usuario (valor nao registrado)."
    return 0
  fi
  local prev
  prev="$(previous_effective "$var")"
  if ! is_blank "$prev"; then
    printf -v "$var" '%s' "$prev"
    fraghub_log "INFO" "${var} reaproveitada da execucao anterior (valor nao registrado)."
    return 0
  fi
  printf -v "$var" '%s' "$(fraghub_generate_password "$len")"
  fraghub_log "INFO" "${var} ausente: gerada automaticamente (valor nao registrado)."
}

apply_secrets() {
  fraghub_log "INFO" "Processando segredos (valores nunca escritos em claro no log)."

  load_input

  ensure_secret FRAGHUB_DB_PASSWORD 24
  ensure_secret FRAGHUB_RCON_PASSWORD 24
  # Segredo do webhook MatchZy -> API: o api-setup.sh grava o mesmo valor em WEBHOOK_SECRET.
  ensure_secret FRAGHUB_WEBHOOK_SECRET 48
  if [[ "${FRAGHUB_ENABLE_GAME_STACK:-0}" == "1" ]]; then
    ensure_secret FRAGHUB_SERVER_PASSWORD 12
    if [[ "${FRAGHUB_ENABLE_SKINS:-0}" == "1" ]]; then
      ensure_secret FRAGHUB_SKINS_DB_PASSWORD 24
    fi
  fi

  write_effective_env
  fraghub_log "INFO" "Configuracao efetiva gravada em ${EFFECTIVE_FILE} (permissoes 600)."

  echo ""
  echo "==> Segredos aplicados"
  echo "    Arquivo efetivo: ${EFFECTIVE_FILE}"
  echo "    Senhas DB/RCON/servidor: definidas (valores nao exibidos no terminal)."
  if [[ "${FRAGHUB_ENABLE_GAME_STACK:-0}" == "1" ]]; then
    echo "    Senha para os amigos entrarem: grep FRAGHUB_SERVER_PASSWORD ${EFFECTIVE_FILE}"
  fi
}

if [[ "${BASH_SOURCE[0]}" == "${0}" ]]; then
  apply_secrets
fi

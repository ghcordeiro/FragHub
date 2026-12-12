#!/usr/bin/env bash

set -o errexit
set -o nounset
set -o pipefail

LOG_FILE="${LOG_FILE:-/tmp/fraghub-installer.log}"
INPUT_DIR="${FRAGHUB_INPUT_DIR:-${HOME}/.fraghub/installer}"
INPUT_FILE="${FRAGHUB_INPUT_FILE:-${INPUT_DIR}/input.env}"

log() {
  local level="$1"
  local message="$2"
  local ts
  ts="$(date '+%Y-%m-%d %H:%M:%S')"
  printf '[%s] [%s] %s\n' "$ts" "$level" "$message" | tee -a "$LOG_FILE"
}

fail() {
  local message="$1"
  log "ERROR" "$message"
  {
    printf '\n'
    printf 'Recuperacao sugerida:\n'
    printf '  1) Verifique o log detalhado: %s\n' "$LOG_FILE"
    printf '  2) Corrija a causa raiz indicada acima.\n'
    printf '  3) Reexecute o installer: bash scripts/installer/install.sh\n'
  } >&2
  exit 1
}

is_blank() {
  [[ -z "${1//[[:space:]]/}" ]]
}

min_len() {
  local s="$1"
  local n="$2"
  [[ "${#s}" -ge "$n" ]]
}

is_valid_email() {
  local e="$1"
  [[ "$e" =~ ^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$ ]]
}

is_valid_optional_domain() {
  local d="$1"
  is_blank "$d" && return 0
  [[ "$d" =~ ^localhost$ ]] && return 0
  [[ "$d" =~ ^[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(\.[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$ ]]
}

# GSLT: token de 32 caracteres hex gerado em https://steamcommunity.com/dev/managegameservers (app 730).
is_valid_optional_gslt() {
  local g="$1"
  is_blank "$g" && return 0
  [[ "$g" =~ ^[A-Za-z0-9]{16,64}$ ]]
}

# Senha que vai entre aspas no .cfg do servidor: sem espaco, aspas, ponto e virgula ou barra invertida.
is_valid_cfg_password() {
  local re='^[^[:space:]";\\]+$'
  [[ "$1" =~ $re ]]
}

is_flag() {
  [[ "$1" == "0" || "$1" == "1" ]]
}

# Pergunta s/N. Devolve 1 ou 0 no stdout.
ask_yes_no() {
  local prompt="$1" default="$2" answer
  while true; do
    printf '%s ' "$prompt" >&2
    read -r answer
    answer="${answer:-$default}"
    case "${answer,,}" in
      s | sim | y | yes) printf '1'; return 0 ;;
      n | nao | não | no) printf '0'; return 0 ;;
    esac
    echo "Responda s ou n." >&2
  done
}

collect_game_inputs() {
  local game_default=n
  [[ "${FRAGHUB_ENABLE_GAME_STACK:-0}" == "1" ]] && game_default=s
  FRAGHUB_ENABLE_GAME_STACK="$(ask_yes_no "Instalar o servidor de jogo CS2 (LinuxGSM + MatchZy, ~60 GB)? [Enter = ${game_default}]" "$game_default")"
  if [[ "$FRAGHUB_ENABLE_GAME_STACK" != "1" ]]; then
    FRAGHUB_GSLT="" FRAGHUB_SERVER_PASSWORD="" FRAGHUB_ENABLE_SKINS=0 FRAGHUB_ENABLE_CSGO=0
    return 0
  fi

  while true; do
    printf 'GSLT do CS2 (app 730; Enter para pular, mas sem ele ninguem de fora conecta): '
    read -rs FRAGHUB_GSLT
    echo
    is_valid_optional_gslt "$FRAGHUB_GSLT" && break
    echo "GSLT invalido: so letras e numeros (16 a 64)."
  done

  while true; do
    printf 'Senha para entrar no servidor (sv_password; Enter para gerar automaticamente): '
    read -rs FRAGHUB_SERVER_PASSWORD
    echo
    is_blank "$FRAGHUB_SERVER_PASSWORD" && break
    if min_len "$FRAGHUB_SERVER_PASSWORD" 4 && is_valid_cfg_password "$FRAGHUB_SERVER_PASSWORD"; then break; fi
    echo "Senha: minimo 4 caracteres, sem espaco, aspas, ponto e virgula ou barra invertida."
  done

  echo ""
  echo "AVISO: skins (WeaponPaints) dao itens que o jogador nao tem. Isso viola as diretrizes"
  echo "da Valve para servidores e pode fazer o GSLT (e a conta Steam dona dele) ser banido."
  echo "Use so com GSLT de conta descartavel, servidor privado com senha."
  FRAGHUB_ENABLE_SKINS="$(ask_yes_no 'Ligar skins (WeaponPaints)? [s/N]' n)"
  FRAGHUB_ENABLE_CSGO="$(ask_yes_no 'Instalar tambem o CS:GO legado (mais ~30 GB)? [s/N]' n)"
}

is_valid_discord_webhook() {
  local u="$1"
  is_blank "$u" && return 0
  [[ "$u" =~ ^https://discord(app)?\.com/api/webhooks/ ]]
}

mask_secret() {
  local s="$1"
  if is_blank "$s"; then
    printf '%s' "(vazio)"
    return
  fi
  if [[ "${#s}" -le 4 ]]; then
    printf '%s' "****"
    return
  fi
  printf '%s***%s' "${s:0:2}" "${s: -2}"
}

write_input_file() {
  local hostname steam_key db_pass rcon_pass admin_email admin_pass domain discord google_id google_secret
  hostname="$1"
  steam_key="$2"
  db_pass="$3"
  rcon_pass="$4"
  admin_email="$5"
  admin_pass="$6"
  domain="$7"
  discord="$8"
  google_id="$9"
  google_secret="${10}"

  mkdir -p "$INPUT_DIR"
  umask 077
  {
    printf '# FragHub installer - input coletado (nao commitar)\n'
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
    printf 'export FRAGHUB_GSLT=%q\n' "${FRAGHUB_GSLT:-}"
    printf 'export FRAGHUB_SERVER_PASSWORD=%q\n' "${FRAGHUB_SERVER_PASSWORD:-}"
    printf 'export FRAGHUB_ENABLE_SKINS=%q\n' "${FRAGHUB_ENABLE_SKINS:-0}"
    printf 'export FRAGHUB_ENABLE_CSGO=%q\n' "${FRAGHUB_ENABLE_CSGO:-0}"
  } >"$INPUT_FILE"
  chmod 600 "$INPUT_FILE"
  log "INFO" "Input salvo em ${INPUT_FILE} (permissoes 600)."
}

collect_inputs() {
  local hostname steam_key db_pass rcon_pass admin_email admin_pass domain discord google_id google_secret

  log "INFO" "Iniciando wizard de configuracao (CLI-REQ-002)."

  while true; do
    printf 'Hostname do servidor (obrigatorio): '
    read -r hostname
    if is_blank "$hostname"; then
      echo "Valor obrigatorio. Informe um hostname nao vazio."
      continue
    fi
    break
  done

  while true; do
    printf 'Steam Web API Key (obrigatorio): '
    read -rs steam_key
    echo
    if is_blank "$steam_key" || ! min_len "$steam_key" 8; then
      echo "Steam Web API Key obrigatoria (minimo 8 caracteres)."
      continue
    fi
    break
  done

  while true; do
    printf 'Senha do banco de dados (Enter para gerar automaticamente depois): '
    read -rs db_pass
    echo
    if ! is_blank "$db_pass" && ! min_len "$db_pass" 8; then
      echo "Senha deve ter no minimo 8 caracteres ou ficar vazia para geracao automatica."
      continue
    fi
    break
  done

  while true; do
    printf 'Senha RCON (Enter para gerar automaticamente depois): '
    read -rs rcon_pass
    echo
    if ! is_blank "$rcon_pass" && { ! min_len "$rcon_pass" 8 || ! is_valid_cfg_password "$rcon_pass"; }; then
      echo "Senha: minimo 8 caracteres, sem espaco, aspas, ponto e virgula ou barra invertida (ou vazia para gerar)."
      continue
    fi
    break
  done

  while true; do
    printf 'Email do admin inicial (obrigatorio): '
    read -r admin_email
    if ! is_valid_email "$admin_email"; then
      echo "Email invalido."
      continue
    fi
    break
  done

  while true; do
    printf 'Senha do admin inicial (obrigatorio, min 8, maiuscula+minuscula+digito): '
    read -rs admin_pass
    echo
    if ! min_len "$admin_pass" 8; then
      echo "Senha do admin deve ter no minimo 8 caracteres."
      continue
    fi
    if [[ ! "$admin_pass" =~ [a-z] ]] || [[ ! "$admin_pass" =~ [A-Z] ]] || [[ ! "$admin_pass" =~ [0-9] ]]; then
      echo "Senha do admin: inclua pelo menos uma maiuscula, uma minuscula e um digito (regra igual a /auth/register)."
      continue
    fi
    break
  done

  while true; do
    printf 'Dominio publico (opcional, ex.: fraghub.example.com): '
    read -r domain
    if ! is_valid_optional_domain "$domain"; then
      echo "Dominio invalido. Deixe vazio ou use FQDN valido / localhost."
      continue
    fi
    break
  done

  while true; do
    printf 'URL do webhook Discord (opcional): '
    read -r discord
    if ! is_valid_discord_webhook "$discord"; then
      echo "Webhook invalido. Use URL https://discord.com/api/webhooks/... (ou discordapp.com) ou deixe vazio."
      continue
    fi
    break
  done

  while true; do
    printf 'Google OAuth Client ID (opcional): '
    read -r google_id
    printf 'Google OAuth Client Secret (opcional): '
    read -rs google_secret
    echo
    if is_blank "$google_id" && is_blank "$google_secret"; then
      break
    fi
    if is_blank "$google_id" || is_blank "$google_secret"; then
      echo "Informe ambos Client ID e Client Secret ou deixe ambos vazios."
      continue
    fi
    break
  done

  collect_game_inputs

  write_input_file "$hostname" "$steam_key" "$db_pass" "$rcon_pass" "$admin_email" "$admin_pass" "$domain" "$discord" "$google_id" "$google_secret"

  echo ""
  echo "==> Resumo (valores sensiveis mascarados)"
  echo "    Hostname:           ${hostname}"
  echo "    Steam API Key:      $(mask_secret "$steam_key")"
  if is_blank "$db_pass"; then
    echo "    Senha DB:           (sera gerada automaticamente)"
  else
    echo "    Senha DB:           $(mask_secret "$db_pass")"
  fi
  if is_blank "$rcon_pass"; then
    echo "    Senha RCON:         (sera gerada automaticamente)"
  else
    echo "    Senha RCON:         $(mask_secret "$rcon_pass")"
  fi
  echo "    Servidor de jogo:   $([[ "$FRAGHUB_ENABLE_GAME_STACK" == "1" ]] && echo sim || echo nao)"
  if [[ "$FRAGHUB_ENABLE_GAME_STACK" == "1" ]]; then
    echo "    GSLT:               $(mask_secret "$FRAGHUB_GSLT")"
    echo "    Senha do servidor:  $(is_blank "$FRAGHUB_SERVER_PASSWORD" && echo '(sera gerada automaticamente)' || echo '****')"
    echo "    Skins:              $([[ "$FRAGHUB_ENABLE_SKINS" == "1" ]] && echo 'LIGADAS (risco de ban do GSLT)' || echo desligadas)"
    echo "    CS:GO legado:       $([[ "$FRAGHUB_ENABLE_CSGO" == "1" ]] && echo sim || echo nao)"
  fi
  echo "    Admin email:        ${admin_email}"
  echo "    Admin senha:        ****"
  echo "    Dominio:            ${domain:-"(nenhum)"}"
  echo "    Discord webhook:    ${discord:-"(nenhum)"}"
  if is_blank "$google_id"; then
    echo "    Google OAuth:       (nao configurado)"
  else
    echo "    Google OAuth:       Client ID $(mask_secret "$google_id") / Secret ****"
  fi
  log "INFO" "Wizard de configuracao concluido."
}

# ---------------------------------------------------------------------------
# Non-interactive mode: skip wizard when all required vars are pre-set
# ---------------------------------------------------------------------------
validate_non_interactive() {
  local ok=1

  if is_blank "${FRAGHUB_SERVER_HOSTNAME:-}"; then
    log "ERROR" "FRAGHUB_SERVER_HOSTNAME e obrigatorio no modo nao-interativo."
    ok=0
  fi
  if is_blank "${FRAGHUB_STEAM_WEB_API_KEY:-}" || ! min_len "${FRAGHUB_STEAM_WEB_API_KEY:-}" 8; then
    log "ERROR" "FRAGHUB_STEAM_WEB_API_KEY e obrigatorio (minimo 8 caracteres)."
    ok=0
  fi
  if ! is_valid_email "${FRAGHUB_ADMIN_EMAIL:-}"; then
    log "ERROR" "FRAGHUB_ADMIN_EMAIL invalido ou ausente."
    ok=0
  fi
  if ! min_len "${FRAGHUB_ADMIN_PASSWORD:-}" 8; then
    log "ERROR" "FRAGHUB_ADMIN_PASSWORD obrigatorio (minimo 8 caracteres)."
    ok=0
  fi
  if [[ ! "${FRAGHUB_ADMIN_PASSWORD:-}" =~ [a-z] ]] || \
     [[ ! "${FRAGHUB_ADMIN_PASSWORD:-}" =~ [A-Z] ]] || \
     [[ ! "${FRAGHUB_ADMIN_PASSWORD:-}" =~ [0-9] ]]; then
    log "ERROR" "FRAGHUB_ADMIN_PASSWORD: inclua maiuscula, minuscula e digito."
    ok=0
  fi
  if ! is_valid_optional_domain "${FRAGHUB_DOMAIN:-}"; then
    log "ERROR" "FRAGHUB_DOMAIN invalido: '${FRAGHUB_DOMAIN:-}'."
    ok=0
  fi
  if ! is_valid_discord_webhook "${FRAGHUB_DISCORD_WEBHOOK:-}"; then
    log "ERROR" "FRAGHUB_DISCORD_WEBHOOK invalido: '${FRAGHUB_DISCORD_WEBHOOK:-}'."
    ok=0
  fi

  local flag
  for flag in FRAGHUB_ENABLE_GAME_STACK FRAGHUB_ENABLE_SKINS FRAGHUB_ENABLE_CSGO; do
    if ! is_flag "${!flag:-0}"; then
      log "ERROR" "${flag} deve ser 0 ou 1."
      ok=0
    fi
  done
  if ! is_valid_optional_gslt "${FRAGHUB_GSLT:-}"; then
    log "ERROR" "FRAGHUB_GSLT invalido: so letras e numeros (16 a 64)."
    ok=0
  fi
  if ! is_blank "${FRAGHUB_SERVER_PASSWORD:-}" && ! is_valid_cfg_password "${FRAGHUB_SERVER_PASSWORD}"; then
    log "ERROR" "FRAGHUB_SERVER_PASSWORD: sem espaco, aspas, ponto e virgula ou barra invertida."
    ok=0
  fi
  if ! is_blank "${FRAGHUB_RCON_PASSWORD:-}" && ! is_valid_cfg_password "${FRAGHUB_RCON_PASSWORD}"; then
    log "ERROR" "FRAGHUB_RCON_PASSWORD: sem espaco, aspas, ponto e virgula ou barra invertida."
    ok=0
  fi
  if [[ "${FRAGHUB_ENABLE_GAME_STACK:-0}" == "1" ]] && is_blank "${FRAGHUB_GSLT:-}"; then
    log "WARN" "FRAGHUB_GSLT vazio: o servidor sobe, mas jogadores de fora da rede nao conseguem entrar."
  fi
  if [[ "${FRAGHUB_ENABLE_SKINS:-0}" == "1" ]]; then
    log "WARN" "FRAGHUB_ENABLE_SKINS=1: WeaponPaints viola as diretrizes da Valve e arrisca ban do GSLT."
  fi

  [[ "$ok" == "1" ]] || fail "Validacao no modo nao-interativo falhou. Corrija as variaveis acima."
}

run_non_interactive() {
  log "INFO" "Modo nao-interativo: lendo configuracao do ambiente."
  validate_non_interactive
  write_input_file \
    "${FRAGHUB_SERVER_HOSTNAME}" \
    "${FRAGHUB_STEAM_WEB_API_KEY}" \
    "${FRAGHUB_DB_PASSWORD:-}" \
    "${FRAGHUB_RCON_PASSWORD:-}" \
    "${FRAGHUB_ADMIN_EMAIL}" \
    "${FRAGHUB_ADMIN_PASSWORD}" \
    "${FRAGHUB_DOMAIN:-}" \
    "${FRAGHUB_DISCORD_WEBHOOK:-}" \
    "${FRAGHUB_GOOGLE_CLIENT_ID:-}" \
    "${FRAGHUB_GOOGLE_CLIENT_SECRET:-}"
  log "INFO" "Configuracao nao-interativa aplicada."
}

if [[ "${BASH_SOURCE[0]}" == "${0}" ]]; then
  if [[ "${FRAGHUB_NON_INTERACTIVE:-0}" == "1" ]]; then
    run_non_interactive
  else
    collect_inputs
  fi
fi

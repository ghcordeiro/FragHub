#!/usr/bin/env bash

set -o errexit
set -o nounset
set -o pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=logging.sh
source "${SCRIPT_DIR}/logging.sh"

INPUT_DIR="${FRAGHUB_INPUT_DIR:-${HOME}/.fraghub/installer}"
FRAGHUB_STATE_DIR="${FRAGHUB_STATE_DIR:-${HOME}/.fraghub/installer/state}"
EFFECTIVE_FILE="${FRAGHUB_EFFECTIVE_ENV:-${INPUT_DIR}/effective.env}"
VERIFY_MARKER="${FRAGHUB_VERIFY_MARKER:-${INPUT_DIR}/verify.passed}"
SUMMARY_MARKER="${FRAGHUB_SUMMARY_MARKER:-${INPUT_DIR}/summary.done}"
FRAGHUB_LINUXGSM_DIR="${FRAGHUB_LINUXGSM_DIR:-${HOME}/fraghub/linuxgsm}"
LOG_FILE="${LOG_FILE:-/tmp/fraghub-installer.log}"

mask() {
  local s="$1"
  if [[ -z "${s//[[:space:]]/}" ]]; then
    printf '%s' "(vazio)"
    return
  fi
  if [[ "${#s}" -le 4 ]]; then
    printf '%s' "****"
    return
  fi
  printf '%s***%s' "${s:0:2}" "${s: -2}"
}

fail() {
  fraghub_fail_actionable "$1" "bash scripts/installer/install.sh"
  exit 1
}

run_summary() {
  [[ -f "$EFFECTIVE_FILE" ]] || fail "Ficheiro efetivo em falta: ${EFFECTIVE_FILE}"
  [[ -f "$VERIFY_MARKER" ]] || fail "Verify em falta (marcador: ${VERIFY_MARKER})."

  # shellcheck disable=SC1090
  set -a
  # shellcheck source=/dev/null
  source "$EFFECTIVE_FILE"
  set +a

  fraghub_log "INFO" "Geracao do resumo final (CLI-REQ-006)."

  echo ""
  echo "=========================================="
  echo "  FragHub — resumo da instalacao (v0.3)"
  echo "=========================================="
  echo ""
  echo "## Configuracao (valores sensiveis mascarados)"
  echo "  Hostname:     ${FRAGHUB_SERVER_HOSTNAME:-n/d}"
  echo "  Dominio:      ${FRAGHUB_DOMAIN:-"(nenhum — HTTP apenas)"}"
  echo "  Admin email:  ${FRAGHUB_ADMIN_EMAIL:-n/d}"
  echo "  Steam key:    $(mask "${FRAGHUB_STEAM_WEB_API_KEY:-}")"
  echo "  Senhas:       **** (ver ${EFFECTIVE_FILE})"
  echo ""
  echo "## Componentes instalados (baseline)"
  echo "  - Nginx (HTTP 80 / HTTPS 443 se configurado depois)"
  echo "  - MariaDB (servico local)"
  echo "  - Node.js 20 LTS"
  echo "  - UFW (22, 80, 443, 27015/udp, 27005/udp; RCON 27015/tcp fechado)"
  echo "  - LinuxGSM: ${FRAGHUB_LINUXGSM_DIR}/linuxgsm.sh"
  echo "  - Utilizador sistema: fraghub"
  echo "  - Banco: fraghub_db + fraghub_app + schema_migrations/users/matches/stats"
  echo "  - Backup DB: /opt/fraghub/scripts/db-backup.sh (cron diario 03:00, retencao 7 dias)"
  echo "  - API backend: /opt/fraghub/api (Express + TypeScript + systemd fraghub-api.service)"
  echo "  - Admin BD: email/senha do wizard (FRAGHUB_ADMIN_*); purge opcional: FRAGHUB_ADMIN_BOOTSTRAP_PURGE=1"
  echo "  - Portal web: /opt/fraghub/portal/dist (build Vite a partir de fraghub-web)"
  echo "  - Nginx: site fraghub em :80 (proxy /api -> API, ficheiros estaticos do portal)"
  if [[ "${FRAGHUB_ENABLE_GAME_STACK:-0}" == "1" ]]; then
    echo "  - Plugins estendidos CS2: CS2-SimpleAdmin, demo-recorder$([[ "${FRAGHUB_ENABLE_SKINS:-0}" == "1" ]] && echo ', WeaponPaints (skins)')"
    [[ "${FRAGHUB_ENABLE_CSGO:-0}" == "1" ]] && echo "  - Plugins estendidos CS:GO: SourceBans++, Weapons & Knives, RankMe"
    echo "  - Entrar no servidor: connect <ip>:27015; password <FRAGHUB_SERVER_PASSWORD do ${EFFECTIVE_FILE:-effective.env}>"
  fi
  echo ""
  echo "## Pendente / proximas milestones"
  echo "  - SSL (certbot) se tiveres dominio: certbot --nginx -d <dominio>"
  echo ""
  echo "## Portas relevantes"
  echo "  - 22   SSH"
  echo "  - 80   HTTP (Nginx)"
  echo "  - 443  HTTPS (opcional)"
  echo "  - 3001 API backend (health: /health)"
  echo "  - 27015/27005/27020  jogo / cliente / SourceTV (quando servidor ativo)"
  echo "  - 3306 MariaDB (localhost apenas — reforcar em hardening)"
  echo ""
  echo "## Ficheiros locais"
  echo "  - Input:    ${INPUT_DIR}/input.env"
  echo "  - Efetivo:  ${EFFECTIVE_FILE}"
  echo "  - Estado:   ${FRAGHUB_STATE_DIR}/steps.env"
  echo "  - Log:      ${LOG_FILE}"
  echo ""
  echo "## Proximos comandos sugeridos"
  echo "  1) cd ${FRAGHUB_LINUXGSM_DIR} && ./linuxgsm.sh install (seguir documentacao LinuxGSM para o jogo alvo)"
  echo "  2) Testar backup manual: /opt/fraghub/scripts/db-backup.sh && ls -lh /opt/fraghub/backups/db"
  echo "  3) Reexecutar installer apos falha: bash scripts/installer/install.sh (etapas concluidas podem ser ignoradas)"
  echo ""

  mkdir -p "$INPUT_DIR"
  umask 077
  date -Iseconds >"$SUMMARY_MARKER"
  chmod 600 "$SUMMARY_MARKER" 2>/dev/null || true
  fraghub_log "INFO" "Resumo concluido. Marcador: ${SUMMARY_MARKER}"
}

if [[ "${BASH_SOURCE[0]}" == "${0}" ]]; then
  run_summary
fi

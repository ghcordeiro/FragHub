#!/usr/bin/env bash
# Configuração do servidor CS2 gerada pelo instalador (ficheiro para `source`).
# Tudo é regravado a partir do effective.env a cada execução, então rodar de novo é seguro.

# Valor que vai entre aspas num .cfg do Source: sem aspas, ponto e vírgula, quebra de linha ou barra invertida.
fraghub_cfg_value_ok() {
  [[ "$1" != *[\"\;\\]* && "$1" != *$'\n'* && "$1" != *$'\r'* ]]
}

# Grava o <instância>.cfg que o LinuxGSM executa no boot (+exec ${selfname}.cfg).
# Uso: fraghub_write_cs2_server_cfg <arquivo> <hostname> <rcon> <senha do servidor> [maxplayers]
fraghub_write_cs2_server_cfg() {
  local path="$1" hostname="$2" rcon="$3" sv_password="$4" maxplayers="${5:-10}" v
  for v in "$hostname" "$rcon" "$sv_password"; do
    fraghub_cfg_value_ok "$v" || return 1
  done
  [[ -n "$rcon" ]] || return 1
  [[ "$maxplayers" =~ ^[0-9]+$ ]] || return 1
  mkdir -p "$(dirname "$path")"
  (
    umask 077
    cat >"$path" <<EOF
// Gerado pelo instalador do FragHub. Mudanças manuais são sobrescritas no próximo install.
// Senhas vêm de ~/.fraghub/installer/effective.env.
hostname "${hostname}"
rcon_password "${rcon}"
sv_password "${sv_password}"
sv_visiblemaxplayers ${maxplayers}
sv_lan 0
// Fora da lista pública da comunidade: amigos entram com connect <ip>:27015; password <senha>.
sv_tags "fraghub,private"
EOF
  )
  chmod 600 "$path"
}

# Grava ou troca gslt="..." no config da instância do LinuxGSM (lgsm/config-lgsm/<instância>/<instância>.cfg).
fraghub_write_lgsm_gslt() {
  local path="$1" gslt="$2" tmp
  [[ -z "$gslt" || "$gslt" =~ ^[A-Za-z0-9]+$ ]] || return 1
  mkdir -p "$(dirname "$path")"
  tmp="$(mktemp)"
  if [[ -f "$path" ]]; then
    grep -v '^gslt=' "$path" >"$tmp" || true
  fi
  printf 'gslt="%s"\n' "$gslt" >>"$tmp"
  chmod 600 "$tmp"
  mv "$tmp" "$path"
}

# config_override.cfg do MatchZy: o mesmo da noite de jogo + webhook para a API (ELO e ranking).
# Uso: fraghub_write_matchzy_override <arquivo> <base> <url do webhook> <segredo>
fraghub_write_matchzy_override() {
  local path="$1" base="$2" url="$3" secret="$4"
  [[ -f "$base" ]] || return 1
  fraghub_cfg_value_ok "$url" && fraghub_cfg_value_ok "$secret" || return 1
  [[ ${#secret} -ge 32 ]] || return 1
  mkdir -p "$(dirname "$path")"
  (
    umask 077
    {
      cat "$base"
      printf '\n// Webhook para a API do FragHub (POST /api/matches/webhook, header x-fraghub-secret).\n'
      printf 'matchzy_remote_log_url "%s"\n' "$url"
      printf 'matchzy_remote_log_header_key "x-fraghub-secret"\n'
      printf 'matchzy_remote_log_header_value "%s"\n' "$secret"
    } >"$path"
  )
  chmod 600 "$path"
}

# knife_override.cfg do MatchZy: ao comecar o round faca, o plugin fraghub-voice avisa a API
# (voz por time). Mesmo URL e segredo do webhook do config_override.cfg.
# Uso: fraghub_write_matchzy_knife_override <arquivo> <url do webhook> <segredo>
fraghub_write_matchzy_knife_override() {
  local path="$1" url="$2" secret="$3"
  fraghub_cfg_value_ok "$url" && fraghub_cfg_value_ok "$secret" || return 1
  [[ ${#secret} -ge 32 ]] || return 1
  mkdir -p "$(dirname "$path")"
  (
    umask 077
    {
      printf '// FragHub: round faca comecou -> API move cada jogador para o canal de voz do time.\n'
      printf 'fraghub_knife_start "%s" "%s"\n' "$url" "$secret"
    } >"$path"
  )
  chmod 600 "$path"
}

# FollowCS2ServerGuidelines no core.json da CounterStrikeSharp. true = trava da Valve ligada (padrão seguro).
# Uso: fraghub_set_follow_guidelines <pasta addons/counterstrikesharp> true|false
fraghub_set_follow_guidelines() {
  local css="$1" value="$2"
  local core="${css}/configs/core.json"
  [[ "$value" == "true" || "$value" == "false" ]] || return 1
  if [[ ! -f "$core" ]]; then
    if [[ -f "${css}/configs/core.example.json" ]]; then
      cp "${css}/configs/core.example.json" "$core"
    else
      mkdir -p "${css}/configs"
      printf '{}\n' >"$core"
    fi
  fi
  python3 - "$core" "$value" <<'PYEOF'
import json, sys
path, value = sys.argv[1], sys.argv[2] == "true"
with open(path) as f:
    d = json.load(f)
d["FollowCS2ServerGuidelines"] = value
with open(path, "w") as f:
    json.dump(d, f, indent=4)
PYEOF
}

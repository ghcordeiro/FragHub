#!/usr/bin/env bash
# Cria ou completa o .env da noite de jogo: gera as senhas que estiverem vazias e pede o GSLT.
# Pode rodar de novo: não troca valor que já existe. O GSLT nunca é impresso.
# Uso: ./gerar-env.sh            (pergunta o GSLT se faltar e houver terminal)
#      FRAGHUB_GSLT=... ./gerar-env.sh
set -euo pipefail
cd "$(dirname "$0")"

env_file=.env
if [[ ! -f "${env_file}" ]]; then
  cp .env.example "${env_file}"
fi
chmod 600 "${env_file}"

get_var() { sed -n "s/^$1=//p" "${env_file}" | tail -n 1; }
set_var() {
  # valores aqui são só [A-Za-z0-9], então o sed é seguro
  if grep -q "^$1=" "${env_file}"; then
    sed -i.bak "s/^$1=.*/$1=$2/" "${env_file}" && rm -f "${env_file}.bak"
  else
    printf '%s=%s\n' "$1" "$2" >>"${env_file}"
  fi
}
rand() { LC_ALL=C tr -dc "$2" </dev/urandom | head -c "$1" || true; }

# Senha dos jogadores: curta e fácil de digitar no console.
[[ -n "$(get_var CS2_PW)" ]] || set_var CS2_PW "$(rand 8 'a-km-z2-9')"
for v in CS2_RCONPW TV_PW FRAGHUB_SKINS_DB_PASSWORD FRAGHUB_ADMIN_DB_PASSWORD FRAGHUB_AGENT_TOKEN; do
  [[ -n "$(get_var "$v")" ]] || set_var "$v" "$(rand 32 'A-Za-z0-9')"
done

gslt="${FRAGHUB_GSLT:-$(get_var FRAGHUB_GSLT)}"
if [[ -z "${gslt}" && -t 0 ]]; then
  read -rsp "Token GSLT (não aparece na tela; Enter para pular): " gslt
  echo
fi
if [[ -n "${gslt}" ]]; then
  [[ "${gslt}" =~ ^[A-Za-z0-9]+$ ]] || { echo "GSLT inválido (esperado só letras e números)." >&2; exit 1; }
  set_var FRAGHUB_GSLT "${gslt}"
fi

demos="$(get_var FRAGHUB_DEMOS_DIR)"
demos="${demos:-./demos}"
mkdir -p "${demos}"
# O servidor roda como uid 1000 dentro do container.
if [[ "$(id -u)" -eq 0 ]]; then chown 1000:1000 "${demos}"; fi

echo "Pronto: ${PWD}/${env_file}"
echo "Senha dos jogadores: $(get_var CS2_PW)"
if [[ -z "$(get_var FRAGHUB_GSLT)" ]]; then
  echo "Falta o GSLT: rode de novo com FRAGHUB_GSLT=... ou num terminal." >&2
fi

#!/bin/bash
# FragHub game-night: hook pre.sh da imagem joedwards32/cs2.
# O entry.sh da imagem faz "source" deste arquivo depois de atualizar o jogo e antes de subir o servidor.
# Ele instala os plugins do versions.lock (conferindo sha256), liga o Metamod no gameinfo.gi
# (todo update do jogo sobrescreve esse arquivo) e grava as configs do MatchZy, do CS2-SimpleAdmin e do WeaponPaints.
# Roda em subshell para o "set -e" não vazar para o entry.sh. Se falhar, o container para:
# melhor do que subir um servidor sem MatchZy e sem gravar demo.

fraghub_pre() (
  set -euo pipefail

  local csgo="${STEAMAPPDIR}/game/csgo"
  local cache="${STEAMAPPDIR}/fraghub-cache"
  local lock="${FRAGHUB_LOCK:-/fraghub/versions.lock}"
  local cfg_src="${FRAGHUB_CFG:-/fraghub/cfg}"
  local css="${csgo}/addons/counterstrikesharp"
  local skins=0
  [[ ",${FRAGHUB_PROFILES:-}," == *",skins,"* ]] && skins=1

  log() { echo "[fraghub] $*"; }

  mkdir -p "$cache"
  local name version group sha url file
  while read -r name version group sha url; do
    [[ -z "${name}" || "${name}" == \#* ]] && continue
    case "${group}" in
      base) ;;
      skins) [[ "${skins}" -eq 1 ]] || continue ;;
      *) continue ;; # "extended" e outros grupos são só do instalador
    esac
    file="${cache}/${sha}"
    if [[ ! -f "${file}" ]]; then
      log "baixando ${name} ${version}"
      curl -fsSL --retry 3 -o "${file}.part" "${url}"
      mv "${file}.part" "${file}"
    fi
    if ! echo "${sha}  ${file}" | sha256sum -c --quiet -; then
      mv "${file}" "${file}.bad"
      log "sha256 de ${name} não confere com o versions.lock; arquivo movido para ${file}.bad"
      exit 1
    fi
    case "${url}" in
      *.tar.gz) tar xzf "${file}" -C "${csgo}" ;;
      # CS2-SimpleAdmin traz counterstrikesharp/ na raiz do ZIP, não addons/.
      *.zip) if grep -q '^counterstrikesharp/' < <(unzip -Z1 "${file}"); then
          unzip -oq "${file}" -d "${csgo}/addons"
        else
          unzip -oq "${file}" -d "${csgo}"
        fi ;;
      *) log "formato desconhecido: ${url}"; exit 1 ;;
    esac
    log "${name} ${version} ok"
  done <"${lock}"

  # Metamod: o servidor só carrega addons se o gameinfo.gi tiver esta linha.
  local gi="${csgo}/gameinfo.gi"
  if ! grep -q 'csgo/addons/metamod' "${gi}"; then
    grep -q 'Game_LowViolence' "${gi}" || { log "gameinfo.gi sem Game_LowViolence; layout mudou"; exit 1; }
    sed -i '/Game_LowViolence/a Game csgo/addons/metamod' "${gi}"
    log "Metamod ligado no gameinfo.gi"
  fi

  # CounterStrikeSharp: a trava de guidelines da Valve só sai com skins.
  local core="${css}/configs/core.json"
  [[ -f "${core}" ]] || cp "${css}/configs/core.example.json" "${core}"
  local follow=true
  [[ "${skins}" -eq 1 ]] && follow=false
  jq --argjson f "${follow}" '.FollowCS2ServerGuidelines = $f | .ServerLanguage = "pt-BR"' "${core}" >"${core}.tmp"
  mv "${core}.tmp" "${core}"

  # MatchZy: config_override.cfg roda depois do config.cfg e sobrevive a updates do plugin.
  install -D -m 644 "${cfg_src}/MatchZy/config_override.cfg" "${csgo}/cfg/MatchZy/config_override.cfg"
  mkdir -p "${csgo}/demos"
  if [[ -n "${FRAGHUB_ADMINS:-}" ]]; then
    jq -n --arg ids "${FRAGHUB_ADMINS}" \
      '$ids | split(",") | map(gsub("\\s"; "")) | map(select(length > 0) | {(.): ""}) | add' \
      >"${csgo}/cfg/MatchZy/admins.json"
    log "admins do MatchZy gravados"
    # Mesmos ids como admin do CounterStrikeSharp: .restore <rodada> exige @css/config; @css/root cobre tudo (!kick, !map...).
    jq -n --arg ids "${FRAGHUB_ADMINS}" \
      '$ids | split(",") | map(gsub("\\s"; "")) | map(select(length > 0) | {("admin_" + .): {identity: ., flags: ["@css/root"]}}) | add' \
      >"${css}/configs/admins.json"
    log "admins do CounterStrikeSharp gravados"
  fi

  # CS2-SimpleAdmin: bans, mutes e logs no MariaDB local (serviço mariadb do compose, sem porta para fora).
  # Métricas e checagem de update desligadas: nada sai da VM. Discord fica vazio (padrão do plugin).
  # O plugin completa o resto do arquivo com os padrões na primeira carga.
  [[ -n "${FRAGHUB_ADMIN_DB_PASSWORD:-}" ]] || { log "FRAGHUB_ADMIN_DB_PASSWORD vazio (rode ./gerar-env.sh)"; exit 1; }
  local sa_cfg="${css}/configs/plugins/CS2-SimpleAdmin"
  mkdir -p "${sa_cfg}"
  (
    umask 077
    jq -n --arg pw "${FRAGHUB_ADMIN_DB_PASSWORD}" '{
      ConfigVersion: 25,
      DatabaseConfig: {
        DatabaseType: "MySQL",
        DatabaseHost: "mariadb",
        DatabasePort: 3306,
        DatabaseUser: "fraghub_admin",
        DatabasePassword: $pw,
        DatabaseName: "fraghub_admin"
      },
      EnableMetrics: false,
      EnableUpdateCheck: false,
      Timezone: "America/Sao_Paulo"
    }' >"${sa_cfg}/CS2-SimpleAdmin.json"
  )
  log "config do CS2-SimpleAdmin gravada"

  # WeaponPaints: só com o perfil skins. Sem ele, o plugin vai para plugins/disabled (a CSS ignora essa pasta).
  local wp="${css}/plugins/WeaponPaints"
  local wp_off="${css}/plugins/disabled/WeaponPaints"
  if [[ "${skins}" -eq 1 ]]; then
    [[ -n "${FRAGHUB_SKINS_DB_PASSWORD:-}" ]] || { log "FRAGHUB_SKINS_DB_PASSWORD vazio"; exit 1; }
    mkdir -p "${css}/configs/plugins/WeaponPaints"
    umask 077
    jq -n --arg pw "${FRAGHUB_SKINS_DB_PASSWORD}" '{
      ConfigVersion: 10,
      SkinsLanguage: "pt-BR",
      DatabaseHost: "mariadb",
      DatabasePort: 3306,
      DatabaseUser: "fraghub_skins",
      DatabasePassword: $pw,
      DatabaseName: "fraghub_skins",
      CmdRefreshCooldownSeconds: 3,
      Website: "",
      MenuType: "selectable"
    }' >"${css}/configs/plugins/WeaponPaints/WeaponPaints.json"
    log "skins LIGADAS (risco de ban do GSLT; ver README)"
  elif [[ -d "${wp}" ]]; then
    mkdir -p "${css}/plugins/disabled"
    # A cópia em disabled/ é só o conteúdo do ZIP em cache; pode ser trocada.
    [[ -d "${wp_off}" ]] && rm -r -- "${wp_off}"
    mv "${wp}" "${wp_off}"
    log "skins desligadas: WeaponPaints movido para plugins/disabled"
  fi
)

fraghub_pre || { echo "[fraghub] pre.sh falhou; o servidor não vai subir" >&2; exit 1; }

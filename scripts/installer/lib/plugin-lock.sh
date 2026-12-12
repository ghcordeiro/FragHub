#!/usr/bin/env bash
# Plugins do CS2 com versão fixa e sha256, lidos do mesmo versions.lock da noite de jogo
# (deploy/game-night/versions.lock). Ficheiro para `source`; precisa de logging.sh e,
# só no canal "latest", de cs2-extended-download.sh.
#
# FRAGHUB_PLUGINS_CHANNEL=latest ignora o lock e baixa o último release sem conferir sha256.
# Serve para testar versão nova antes de atualizar o lock; não use em servidor de verdade.

FRAGHUB_PLUGINS_LOCK="${FRAGHUB_PLUGINS_LOCK:-$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)/deploy/game-night/versions.lock}"
FRAGHUB_PLUGIN_CACHE="${FRAGHUB_PLUGIN_CACHE:-${FRAGHUB_INPUT_DIR:-${HOME}/.fraghub/installer}/plugin-cache}"

# Imprime "versão sha256 url" do plugin no lock.
fraghub_lock_entry() {
  local want="$1" name version _group sha url
  [[ -f "$FRAGHUB_PLUGINS_LOCK" ]] || return 1
  while read -r name version _group sha url; do
    [[ -z "$name" || "$name" == \#* ]] && continue
    if [[ "$name" == "$want" ]]; then
      printf '%s %s %s\n' "$version" "$sha" "$url"
      return 0
    fi
  done <"$FRAGHUB_PLUGINS_LOCK"
  return 1
}

fraghub_latest_url() {
  case "$1" in
    metamod) fraghub_metamod_tar_url ;;
    counterstrikesharp) fraghub_css_zip_url ;;
    matchzy) fraghub_matchzy_zip_url ;;
    weaponpaints) fraghub_github_weaponpaints_zip_url ;;
    simpleadmin) fraghub_github_cs2_simpleadmin_zip_url ;;
    anybaselib) fraghub_github_named_asset_url NickFox007/AnyBaseLibCS2 AnyBaseLib.zip ;;
    playersettings) fraghub_github_named_asset_url NickFox007/PlayerSettingsCS2 PlayerSettings.zip ;;
    menumanager) fraghub_github_named_asset_url NickFox007/MenuManagerCS2 MenuManager.zip ;;
    *) return 1 ;;
  esac
}

# Baixa (com cache por sha256) e confere o pacote. Define FRAGHUB_PLUGIN_FILE, _URL e _VERSION.
# Não imprime nada no stdout além do log, por isso devolve o resultado em variáveis.
fraghub_plugin_fetch() {
  local name="$1" version sha url file entry
  mkdir -p "$FRAGHUB_PLUGIN_CACHE"
  if [[ "${FRAGHUB_PLUGINS_CHANNEL:-lock}" == "latest" ]]; then
    url="$(fraghub_latest_url "$name")" || return 1
    version="latest"
    sha=""
    file="${FRAGHUB_PLUGIN_CACHE}/latest-${name}"
    rm -f "$file"
  else
    entry="$(fraghub_lock_entry "$name")" || {
      fraghub_log "ERROR" "Plugin ${name} ausente em ${FRAGHUB_PLUGINS_LOCK}."
      return 1
    }
    read -r version sha url <<<"$entry"
    file="${FRAGHUB_PLUGIN_CACHE}/${sha}"
  fi
  if [[ ! -f "$file" ]]; then
    fraghub_log "INFO" "A descarregar ${name} ${version}: ${url}"
    curl -fsSL --retry 3 -o "${file}.part" "$url" || return 1
    mv "${file}.part" "$file"
  fi
  if [[ -n "$sha" ]] && ! printf '%s  %s\n' "$sha" "$file" | sha256sum -c --quiet - >/dev/null 2>&1; then
    mv "$file" "${file}.bad"
    fraghub_log "ERROR" "sha256 de ${name} nao confere com ${FRAGHUB_PLUGINS_LOCK} (arquivo movido para ${file}.bad)."
    return 1
  fi
  FRAGHUB_PLUGIN_FILE="$file"
  FRAGHUB_PLUGIN_URL="$url"
  FRAGHUB_PLUGIN_VERSION="$version"
}

# Extrai o pacote em game/csgo. Layouts aceitos na raiz do pacote:
#   addons/ e cfg/          Metamod, CounterStrikeSharp, MatchZy, WeaponPaints build-484+
#   counterstrikesharp/     CS2-SimpleAdmin
#   WeaponPaints/           WeaponPaints antes do build-484
fraghub_plugin_extract() {
  local file="$1" url="$2" dst="$3" tmp found=0
  tmp="$(mktemp -d)"
  case "$url" in
    *.tar.gz) tar -xzf "$file" -C "$tmp" ;;
    *.zip) unzip -q -o "$file" -d "$tmp" ;;
    *)
      rm -r -- "$tmp"
      return 1
      ;;
  esac
  if [[ -d "${tmp}/addons" ]]; then
    mkdir -p "${dst}/addons"
    cp -a "${tmp}/addons/." "${dst}/addons/"
    found=1
  fi
  if [[ -d "${tmp}/cfg" ]]; then
    mkdir -p "${dst}/cfg"
    cp -a "${tmp}/cfg/." "${dst}/cfg/"
    found=1
  fi
  if [[ -d "${tmp}/counterstrikesharp" ]]; then
    mkdir -p "${dst}/addons/counterstrikesharp"
    cp -a "${tmp}/counterstrikesharp/." "${dst}/addons/counterstrikesharp/"
    found=1
  fi
  if [[ -d "${tmp}/WeaponPaints" ]]; then
    mkdir -p "${dst}/addons/counterstrikesharp/plugins/WeaponPaints"
    cp -a "${tmp}/WeaponPaints/." "${dst}/addons/counterstrikesharp/plugins/WeaponPaints/"
    found=1
  fi
  rm -r -- "$tmp"
  [[ "$found" == "1" ]]
}

# Baixa, confere e extrai. FRAGHUB_CS2_SKIP_GITHUB_DOWNLOAD=1 pula tudo (testes).
fraghub_plugin_install() {
  local name="$1" dst="$2"
  FRAGHUB_PLUGIN_VERSION=""
  if [[ "${FRAGHUB_CS2_SKIP_GITHUB_DOWNLOAD:-0}" == "1" ]]; then
    fraghub_log "WARN" "FRAGHUB_CS2_SKIP_GITHUB_DOWNLOAD=1: a saltar download de ${name}."
    return 0
  fi
  fraghub_plugin_fetch "$name" || return 1
  fraghub_plugin_extract "$FRAGHUB_PLUGIN_FILE" "$FRAGHUB_PLUGIN_URL" "$dst" || {
    fraghub_log "ERROR" "Pacote ${name} com layout desconhecido (${FRAGHUB_PLUGIN_URL})."
    return 1
  }
  fraghub_log "INFO" "${name} ${FRAGHUB_PLUGIN_VERSION} extraido em ${dst}."
}

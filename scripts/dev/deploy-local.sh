#!/bin/bash
# Dev helper: sync the API and portal from a clone into an existing install and restart.
# Run as root (or with sudo) on the server. Paths come from env vars:
#   FRAGHUB_REPO      clone of this repo           (default: repo containing this script)
#   FRAGHUB_API_DIR   installed API                (default: /opt/fraghub/api)
#   FRAGHUB_WEB_DIST  installed portal build       (default: /opt/fraghub/portal/dist)
#   FRAGHUB_MATCHZY_BACKUP_PATH  optional, added to the API .env if missing
set -euo pipefail

REPO="${FRAGHUB_REPO:-$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)}"
SRC="$REPO/services/fraghub-api/src"
DST="${FRAGHUB_API_DIR:-/opt/fraghub/api}"
WEB_SRC="$REPO/fraghub-web"
WEB_DST="${FRAGHUB_WEB_DIST:-/opt/fraghub/portal/dist}"

echo "==> Sincronizando fonte da API (todos os arquivos)..."
rsync -a --no-o --no-g --exclude="*.test.ts" "$SRC/" "$DST/src/"

if [[ -n "${FRAGHUB_MATCHZY_BACKUP_PATH:-}" ]]; then
  echo "==> Verificando .env..."
  grep -q MATCHZY_BACKUP_PATH "$DST/.env" ||
    echo "MATCHZY_BACKUP_PATH=$FRAGHUB_MATCHZY_BACKUP_PATH" >>"$DST/.env"
fi

echo "==> Build da API..."
(cd "$DST" && npm run build)

echo "==> Reiniciando serviço..."
systemctl restart fraghub-api

echo "==> Build do frontend..."
(cd "$WEB_SRC" && npm run build)

echo "==> Copiando frontend..."
rsync -a --no-o --no-g --delete "$WEB_SRC/dist/" "$WEB_DST/"

echo "==> Pronto!"

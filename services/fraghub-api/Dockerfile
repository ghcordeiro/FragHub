# Imagem da fraghub-api. Contexto: raiz do repo (docker build -f services/fraghub-api/Dockerfile .).
# Leva as migrações do instalador (database-baseline.sh + sql/database): o migrar.sh aplica pela tabela
# schema_migrations, igual ao instalador. Skins (WeaponPaints) seguem desligadas sem FRAGHUB_ENABLE_SKINS=1;
# com 1, o migrar.sh também cria as tabelas wp_* no banco das skins e a API serve o catálogo daqui.
FROM --platform=$BUILDPLATFORM node:24-slim AS build
WORKDIR /app
COPY services/fraghub-api/package.json services/fraghub-api/package-lock.json ./
RUN npm ci
COPY services/fraghub-api/ ./
# bcrypt traz binários prontos de todas as plataformas: o node_modules daqui serve na imagem final.
RUN npm run build && npm prune --omit=dev

# Catálogo de skins (data/*_en.json do WeaponPaints, GPL-3.0) na mesma versão do versions.lock, com sha256.
FROM --platform=$BUILDPLATFORM alpine:3.22 AS skins-catalog
RUN apk add --no-cache curl unzip
COPY deploy/game-night/versions.lock /tmp/versions.lock
RUN set -eu; set -- $(awk '$1 == "weaponpaints" {print $4, $5}' /tmp/versions.lock); \
    curl -fsSL --retry 3 -o /tmp/wp.zip "$2"; echo "$1  /tmp/wp.zip" | sha256sum -c -; \
    mkdir /catalog; unzip -j -q /tmp/wp.zip 'addons/counterstrikesharp/plugins/WeaponPaints/data/*_en.json' -d /catalog; \
    ls /catalog | grep -q '^skins_en.json$'

FROM node:24-slim
RUN apt-get update && apt-get install -y --no-install-recommends mariadb-client && apt-get clean
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=skins-catalog /catalog ./assets/skins-catalog
COPY scripts/installer/database-baseline.sh scripts/installer/logging.sh installer/
COPY scripts/installer/sql/database installer/sql/database
COPY scripts/installer/sql/plugins-cs2/001_weaponpaints.sql installer/sql/plugins-cs2/
COPY services/fraghub-api/migrar.sh ./
USER node
EXPOSE 3001
CMD ["node", "dist/index.js"]

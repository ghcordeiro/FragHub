# Imagem da fraghub-api. Contexto: raiz do repo (docker build -f services/fraghub-api/Dockerfile .).
# Leva as migrações do instalador (database-baseline.sh + sql/database): o migrar.sh aplica pela tabela
# schema_migrations, igual ao instalador. Skins (WeaponPaints) seguem desligadas sem FRAGHUB_ENABLE_SKINS=1.
FROM --platform=$BUILDPLATFORM node:24-slim AS build
WORKDIR /app
COPY services/fraghub-api/package.json services/fraghub-api/package-lock.json ./
RUN npm ci
COPY services/fraghub-api/ ./
# bcrypt traz binários prontos de todas as plataformas: o node_modules daqui serve na imagem final.
RUN npm run build && npm prune --omit=dev

FROM node:24-slim
RUN apt-get update && apt-get install -y --no-install-recommends mariadb-client && apt-get clean
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY scripts/installer/database-baseline.sh scripts/installer/logging.sh installer/
COPY scripts/installer/sql/database installer/sql/database
COPY services/fraghub-api/migrar.sh ./
USER node
EXPOSE 3001
CMD ["node", "dist/index.js"]

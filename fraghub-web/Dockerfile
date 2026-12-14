# Imagem do portal (SPA estática). Contexto: raiz do repo (docker build -f fraghub-web/Dockerfile .).
# A API fica no mesmo host em /api (o proxy da frente manda /api para a fraghub-api sem tirar o prefixo).
FROM --platform=$BUILDPLATFORM node:24-slim AS build
WORKDIR /app
COPY fraghub-web/package.json fraghub-web/package-lock.json ./
RUN npm ci
COPY fraghub-web/ ./
ARG VITE_API_URL=/api
ARG VITE_ENABLE_SKINS=0
RUN npm run build

FROM nginxinc/nginx-unprivileged:1.29-alpine
COPY fraghub-web/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 8080

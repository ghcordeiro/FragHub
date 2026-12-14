#!/bin/sh
# Entrypoint do serviço mariadb: garante o banco e o usuário do CS2-SimpleAdmin a cada start.
# O /docker-entrypoint-initdb.d só roda em volume vazio; o --init-file roda sempre, com privilégio
# total, antes de o banco aceitar conexões. Vale para volume antigo e para senha trocada no .env.
set -eu

pw="${FRAGHUB_ADMIN_DB_PASSWORD:?defina FRAGHUB_ADMIN_DB_PASSWORD (rode ./gerar-env.sh)}"
# A senha entra num SQL entre aspas: só letras e números (o gerar-env.sh gera assim).
case "$pw" in
  *[!A-Za-z0-9]*) echo "FRAGHUB_ADMIN_DB_PASSWORD deve ter só letras e números" >&2; exit 1 ;;
esac

f=/run/fraghub-init.sql
umask 077
cat >"$f" <<EOF
CREATE DATABASE IF NOT EXISTS fraghub_admin;
CREATE USER IF NOT EXISTS 'fraghub_admin'@'%' IDENTIFIED BY '${pw}';
ALTER USER 'fraghub_admin'@'%' IDENTIFIED BY '${pw}';
GRANT ALL PRIVILEGES ON fraghub_admin.* TO 'fraghub_admin'@'%';
EOF
chown mysql:mysql "$f"

exec docker-entrypoint.sh mariadbd --init-file="$f" "$@"

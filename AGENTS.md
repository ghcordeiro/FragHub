# AGENTS.md

Guide for coding agents (Codex, Cursor, Claude Code, Copilot and others) and for humans who
work like one. Paths are relative to the repo root.

## Layout

| Path | What it is |
|---|---|
| `scripts/installer/` | Bash installer for Ubuntu 22.04/24.04. Entry point: `install.sh` |
| `services/fraghub-api/` | HTTP API (Express, TypeScript, Knex, MariaDB). Template copied by `api-setup.sh` |
| `services/fraghub-sysadmin/` | Server management panel (Express + React), loopback-only, token required |
| `fraghub-web/` | Web portal (React, Vite, TypeScript) |
| `plugins/cs2/`, `plugins/csgo/` | Game plugins (CounterStrikeSharp C#, SourceMod) |
| `deploy/game-night/` | Private CS2 server with MatchZy via Docker (no installer) |
| `tests/installer/` | BATS tests and test plans for the installer |
| `docs/` | ADRs, C4 notes, repo structure, deployment guide |
| `docs/dev/specs/`, `docs/dev/planning/` | Historical SDD artifacts (specs, plans, validation logs) |

## Checks (same as CI)

```bash
# API
cd services/fraghub-api && npm ci && npm run build && npm test -- --coverage && npx prettier --check .
# Web portal
cd fraghub-web && npm ci && npx tsc --noEmit && npm run lint && npm test && npm run build
# SysAdmin
cd services/fraghub-sysadmin && npm ci && npm test && npm run build
# Installer
shellcheck --severity=error --shell=bash scripts/installer/*.sh scripts/upgrade.sh
bats tests/installer/
```

Run the checks for every package you touch before opening a PR.

## Rules

- Never commit secrets. Real values live in `~/.fraghub/installer/effective.env` (0600) or in
  `clients/*.env` (gitignored). `config.example.env` holds placeholders only.
- Never print the GSLT, RCON password or webhook secret in logs.
- Installer steps must stay idempotent: a re-run of `install.sh` must not break a working install.
- Database changes go in a new numbered migration in `scripts/installer/sql/database/`. Never edit
  a migration that already shipped.
- Plugin versions are pinned with sha256 in `deploy/game-night/versions.lock`. Bump them there.
- Skins (WeaponPaints) stay opt-in (`FRAGHUB_ENABLE_SKINS=0` by default): they break Valve's
  server guidelines and can get a GSLT banned.
- No absolute paths from your own machine in committed files.
- Conventional Commits (`feat:`, `fix:`, `docs:`, `chore:` ...). One PR per coherent change.
- Non-trivial features: write a short spec first (see `docs/dev/specs/features/` for examples)
  and record architecture decisions as ADRs in `docs/adr/`.

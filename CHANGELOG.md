# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added
- Admin > Servers is real in the lab: with `GAME_NIGHT_POWER_URL` it lists only the game-night CS2 with its
  real state from `fraghub-power` (off, starting, online, stopping; players, map and uptime), Start/Stop go
  through the power (same path as TeamSpeak and the game night page), Restart sends `quit` over RCON through
  the VM agent (compose restarts the container) and the RCON console runs through the power and the agent
  (allowlist checked in the API and again in the agent). Buttons follow the state, Stop/Restart ask for
  confirmation, and the page polls every 5 s while the server starts or stops. Without the power, CS:GO only
  shows up when `RCON_PASSWORD_CSGO` is set.

- Game night page in the portal (`/noite`): server state (off, starting, online with N players),
  copyable `connect` (password only for logged-in users) and Start/Stop buttons for the new
  `organizer` role (set by an admin in Admin > Players). The API proxies `/api/game-night/*` to the
  lab's `fraghub-power` service (`GAME_NIGHT_POWER_URL`, `GAME_NIGHT_POWER_TOKEN`; 503 without them).
  See `docs/noite-de-jogo.md`.
- Skins page in the portal (`/skins`) to pick weapon skins, gloves, agents and MVP music for the
  WeaponPaints plugin. Optional and off by default, like the plugin: the API answers
  `404 SKINS_DISABLED` on `/api/skins/*` unless `FRAGHUB_ENABLE_SKINS=1`, and the page and menu
  link only exist in a portal built with `VITE_ENABLE_SKINS=1`. Spec: `services/fraghub-api/SKINS.md`.
- API reads and writes the `wp_*` tables in the plugin's own `fraghub_skins` database, with the
  `fraghub_skins` user (no access to the API tables). The installer writes `SKINS_DB_*` to the API
  `.env` and copies the catalog JSON from the pinned WeaponPaints package; nothing is vendored in the repo.
- Sign in with Steam (`/api/auth/steam/login`), creating the account on first login.
- `docs/desenho-instalador-windows.md`: design proposal for a Windows installer (not implemented).

### Removed
- Dependabot (`.github/dependabot.yml`): dependencies are updated by hand.

### Fixed
- Admin > Players no longer shows the ban button on the admin's own row (the API already refused it).
- `POST /api/admin/servers/:id/rcon` was shadowed by `/servers/:id/:action` and always answered 400.
- Portal crashed after login (`user.name` undefined in the nav bar): the API now also returns
  `name` and `steamId` in the user object.

### Security
- Steam OpenID responses are checked before trusting `claimed_id`, for both linking and login:
  `return_to` must be our callback with the same `state`, `op_endpoint` must be Steam,
  `claimed_id`/`identity`/`return_to`/`response_nonce` must be signed, and the nonce must be fresh
  and unused; only then `check_authentication`. Before, an assertion issued for another site was accepted.

## [0.9.0] - 2026-12-14

First tagged release. Everything before this was developed on `main` without tags; that
untagged history is summarized at the end of this file.

### Added
- Game night: private CS2 server with Docker in `deploy/game-night/` (`joedwards32/cs2`,
  Metamod, CounterStrikeSharp, MatchZy), plugins pinned with sha256 in `versions.lock`, optional
  `skins` profile with its own MariaDB, Oracle Cloud scripts to create, start and stop the VM (#31).
- Installer: wizard asks whether to install the game server; `FRAGHUB_GSLT` written to the
  LinuxGSM config and masked in logs; generated `hostname`, `rcon_password` and `sv_password`
  (`FRAGHUB_SERVER_PASSWORD`); MatchZy webhook pointed at the API with `x-fraghub-secret` (#32).
- Installer: `FRAGHUB_ENABLE_SKINS` (off by default, with GSLT ban warning) and
  `FRAGHUB_ENABLE_CSGO` (off by default); skins use a separate `fraghub_skins` database (#32).
- Installer: plugins read from the shared `versions.lock` with sha256 check and cache;
  `FRAGHUB_PLUGINS_CHANNEL=latest` as escape hatch; `cs2-plugin-watch` opens a PR to bump the
  lock (#32).
- CI jobs for the web build, SysAdmin build and tests, C# plugin build and `npm audit` on
  production deps; `.github/dependabot.yml` (#20, #33).
- `SECURITY.md` (#33), issue and PR templates, `AGENTS.md` for coding agents, screenshots in the
  README (#34 and this release).
- Voice per team on TeamSpeak 6: when MatchZy starts the knife round, the new CS2 plugin
  `fraghub-voice` tells the API and each player moves to their team channel ("Time A"/"Time B");
  everyone goes back to "Lobby" on `series_end`. Off unless `TS_WEBQUERY_URL` and
  `TS_WEBQUERY_API_KEY` are set. Players link their TeamSpeak UID on the profile page (migration 012),
  or match by nickname. Spec: `docs/dev/specs/features/voice-teamspeak/spec.md`, ADR 0009.
- Web portal: ESLint (flat config with `react-hooks` and `jsx-a11y`) and Vitest with Testing
  Library (loading/error/empty states, mobile menu). Both run in CI.
- Web portal: `dev/mock-api.mjs`, a fake API for local dev and screenshots (`MOCK_FAIL=1` for errors).

### Changed
- SysAdmin panel listens on `127.0.0.1`, `trust proxy` only for loopback, `SYSADMIN_TOKEN`
  required; sudoers reduced to exact `systemctl` lines; paths read from `effective.env` (#33).
- API: `bcrypt` 6, `zod` 4, `express` 4.22.3; `uuid` replaced by `crypto.randomUUID` (#33).
- Installer re-runs keep the passwords generated on the first run (#32).
- `fraghub-cs2` service is enabled and started by the installer (#32).
- Repo cleanup: personal agent files removed, `.specs/` and `.planning/` moved to `docs/dev/`,
  `STRUCTURE.md` and `DEPLOYMENT.md` moved to `docs/`, `deploy.sh` became
  `scripts/dev/deploy-local.sh` with env-based paths (#34).
- README rewritten with an honest status section; roadmap no longer claims a 1.0 release.
- API coverage threshold set to the measured floor (lines 24%) as a ratchet (#20).

### Fixed
- Installer failed at `plugins_cs2` because the WeaponPaints ZIP layout changed (#32).
- Game server started without GSLT, password or RCON (#32).
- CI: orphan gitlink that broke checkout, Prettier, BATS `EUID` test, broken YAML in
  `cs2-plugin-watch.yml` (#20).
- UFW no longer opens `27015/tcp` (RCON) (#32).
- Web portal: pages no longer shrink to their content on desktop; no horizontal scroll at 390 px
  (tables scroll inside their card); no blank line in the home hero.
- Web portal: error and "nothing here" messages no longer show at the same time.
- Web portal: mobile menu has `aria-controls`, a Portuguese label, closes on Escape and on navigation.
- Web portal: React and the router ship in their own chunks and recharts loads only with the ELO
  chart; the entry chunk went from 328 kB to 16 kB.
- Installer: migration 011 (HLTV rating, scrims, `queue_sessions.match_format`) was missing from
  `database-baseline.sh`, so new installs never got it. It now runs before 012 and is idempotent
  (`ADD COLUMN IF NOT EXISTS`): it no longer fails on the `stats` columns that 006 already creates,
  and databases where it was applied by hand take it again without error. New
  `tests/installer/database-migrations.bats` runs against a MariaDB service in CI.

### Security
- `npm audit --omit=dev` reports 0 vulnerabilities in the API, SysAdmin and web packages
  (was 2 critical in the API and 1 in SysAdmin) (#33).
- Forged `X-Forwarded-For` no longer bypasses the SysAdmin LAN check (#33).
- Skins database password is now required by the compose file instead of defaulting to empty (#33).

### Not tested yet
- Real game download and boot with a GSLT, players joining from outside, and a finished match
  reaching `/matches` with ELO updated. See the Status section of the README.

## History before 0.9.0 (untagged)

These entries were written during early development (March and April 2026). None of these
versions was tagged or released, and the old "1.0.0 production release" entry was premature.
The work they describe is included in 0.9.0.

- **"1.0"**: upgrade command with backup and rollback (`scripts/upgrade.sh`), CI pipeline,
  unit tests, contributing docs.
- **0.6**: admin panel (dashboard, player management, server control, RCON with command
  allowlist, audit log).
- **0.5**: matchmaking queue with ELO-based team balancing, Discord notifications, in-game level
  tags.
- **0.4**: React portal (login, register, profiles, leaderboard), Nginx reverse proxy with
  Certbot.
- **0.3**: players and matches API, MatchZy webhook, ELO engine.
- **0.2**: MariaDB baseline with migrations, auth API (email/password, Google OAuth, JWT with
  refresh rotation), Steam linking.
- **0.1**: interactive installer, LinuxGSM game server provisioning, pre-checks, systemd, UFW.

[Unreleased]: https://github.com/ghcordeiro/FragHub/compare/v0.9.0...HEAD
[0.9.0]: https://github.com/ghcordeiro/FragHub/releases/tag/v0.9.0

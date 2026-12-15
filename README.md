# FragHub

> Open source toolkit for CS2 community servers: game server, matchmaking with ELO, web portal
> and an interactive installer for Ubuntu.

[![CI](https://github.com/ghcordeiro/FragHub/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/ghcordeiro/FragHub/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/ghcordeiro/FragHub?include_prereleases&sort=semver)](https://github.com/ghcordeiro/FragHub/releases)
[![License: GPL v3](https://img.shields.io/badge/License-GPLv3-blue.svg)](LICENSE)
![Node](https://img.shields.io/badge/node-20%2B-339933)

![FragHub home](docs/img/home.jpg)

## Status

**Pre-1.0 (`v0.9.x`).** The pieces exist and build, but nobody has run a full real match through
the whole stack yet. Use it for a private server with friends, not for a public community.

| Area | State |
|---|---|
| CI | Green on `main`: API tests, SysAdmin tests, BATS, ShellCheck, Prettier, builds of web / SysAdmin / C# plugins, `npm audit` (no high or critical in production deps) |
| Game night (`deploy/game-night/`) | Compose file, plugin hook and OCI scripts validated statically and inside the image with a fake game tree. **Not yet run with the real game, a GSLT and players connecting from outside** |
| Installer (`scripts/installer/`) | Game steps tested in a clean Ubuntu 24.04 container with real MariaDB and real plugin downloads (LinuxGSM/SteamCMD and `systemctl` stubbed). **Not tested on a real VM end to end with the game running** |
| Match results to portal | MatchZy webhook is configured and the API route is unit tested. **A finished match reaching `/matches` and updating ELO has not been seen live** |
| API (`services/fraghub-api`) | ~100 unit tests, line coverage ~25%. Routes with database access have no tests yet |
| Web portal (`fraghub-web`) | Builds and typechecks. No tests, no ESLint. Known layout bugs on desktop width and mobile nav |
| SysAdmin panel | Loopback-only, token required, tested. Optional and installed by hand (not in `install.sh`) |
| CS:GO legacy | Opt-in in the installer. The SourceMod plugin is not built in CI |

The screenshots below come from the real portal build served against a mock API with made-up data.

| Ranking | Player profile | Match |
|---|---|---|
| ![Ranking](docs/img/leaderboard.jpg) | ![Profile](docs/img/profile.jpg) | ![Match](docs/img/match.jpg) |

## Quick start

### Option A: game night (Docker, no installer)

A private, password-protected CS2 server with MatchZy (knife round, `.ready`, pauses, demos), for
a 5v5 with friends. Needs an x86-64 Linux host with Docker, ~60 GB of disk, UDP 27015 open and a
[GSLT](https://steamcommunity.com/dev/managegameservers) (app 730).

```bash
git clone https://github.com/ghcordeiro/FragHub.git
cd FragHub/deploy/game-night
./gerar-env.sh            # generates passwords, asks for the GSLT (hidden input)
docker compose up -d
docker logs -f fraghub-cs2
```

Players join from the console with `connect <ip>:27015; password <password>`. The full guide
(Portuguese) covers Oracle Cloud VM scripts, admins, demos and costs:
[deploy/game-night/README.md](deploy/game-night/README.md).

### Option B: full stack (installer)

Game server, MariaDB, API, web portal and Nginx on one Ubuntu 22.04/24.04 x86-64 machine. The
installer needs a full clone (it resolves paths relative to `scripts/installer/`).

```bash
git clone https://github.com/ghcordeiro/FragHub.git
cd FragHub
bash scripts/installer/install.sh
```

The wizard asks whether to install the CS2 server. If yes, it asks for the GSLT (masked in logs,
stored only in `~/.fraghub/installer/effective.env` and the LinuxGSM config), the join password,
skins and legacy CS:GO (both off by default). It writes `hostname`, `rcon_password` and
`sv_password`, points the MatchZy webhook at the API and starts `fraghub-cs2`. Plugin versions are
pinned with sha256 in `deploy/game-night/versions.lock`. Re-runs are idempotent and keep the
generated passwords.

Non-interactive: copy `config.example.env`, fill it in and run
`bash scripts/installer/install.sh --config <file>`. The file is `source`d, so only use a file you
wrote.

> **Skins warning:** `FRAGHUB_ENABLE_SKINS=1` installs WeaponPaints and sets
> `FollowCS2ServerGuidelines=false`. Giving players items they do not own breaks Valve's server
> guidelines and can get the GSLT and its Steam account banned. Only use it with a throwaway
> account's GSLT on a private, password-protected server.

### Voice per team (TeamSpeak 6, optional)

Everyone waits in a "Lobby" channel. When the knife round starts, the API moves each player to
their team channel ("Time A" for the side that starts CT, "Time B" for TR); on `series_end` everyone
goes back to "Lobby". Channels are created if missing. To turn it on, enable the TeamSpeak WebQuery
(HTTP, keep it off the public internet), create a key with `apikeyadd scope=write lifetime=0` and
add to the API `.env`:

```bash
TS_WEBQUERY_URL=http://<private-ip>:10080
TS_WEBQUERY_API_KEY=<key>
# optional: TS_SERVER_ID=1, TS_CHANNEL_LOBBY=Lobby, TS_CHANNEL_TEAM_A=Time A, TS_CHANNEL_TEAM_B=Time B
```

Players paste their TeamSpeak identity UID (unique ID, in the client's identity settings) on their
profile page. Without it, the API matches a TeamSpeak nickname equal to the FragHub or in-game name.
Players not on TeamSpeak are skipped; a TeamSpeak outage never blocks the match. Details:
[spec](docs/dev/specs/features/voice-teamspeak/spec.md).

### Requirements

| Component | Game night | Full stack |
|---|---|---|
| OS | Any x86-64 Linux with Docker | Ubuntu 22.04 or 24.04 LTS, x86-64 |
| CPU / RAM | 2 vCPU / 8 GB | 4 vCPU / 8 GB |
| Disk | 60 GB | 80 GB |
| Network | UDP 27015 reachable (no CGNAT) | Same, plus 80/443 for the portal |

ARM hosts do not work: the CS2 dedicated server only ships for x86-64.

## What is in the repo

| Path | What it is |
|---|---|
| `scripts/installer/` | Interactive installer (bash, systemd, MariaDB, UFW, Nginx, Certbot) |
| `services/fraghub-api/` | REST API: auth (email/password, Google OAuth, Steam linking), players, matches webhook, queue, live state, admin. Express, TypeScript, Knex |
| `fraghub-web/` | Portal: ranking, profiles with ELO chart, match history, queue, admin pages. React, Vite, TypeScript |
| `services/fraghub-sysadmin/` | Server management panel (services, logs, database, CS2 updates) |
| `plugins/cs2/` | CounterStrikeSharp plugins: `fraghub-tags` (level tag in game), `fraghub-x1draft` (1v1 map draft), `fraghub-voice` (knife round start → API, for voice per team) |
| `plugins/csgo/` | SourceMod plugin `fraghub-tags` |
| `deploy/game-night/` | Docker setup for a private CS2 server |

Ranking uses FragHub's own 10-level scale on top of a team Elo with a per-player performance adjustment
(details in [docs/dev/specs/project/LEVELS.md](docs/dev/specs/project/LEVELS.md)).

## Roadmap

- [x] Installer, database baseline, API, portal, queue, admin panel (built in early 2026)
- [x] CI green, Dependabot (#20)
- [x] Game night with Docker (#31)
- [x] Installer installs a working game server: GSLT, passwords, MatchZy webhook, pinned plugins (#32)
- [x] Production dependency CVEs fixed, SysAdmin panel locked down (#33)
- [x] Repo cleanup and docs (#34, this release)
- [ ] First real game night with the Docker setup
- [ ] Full installer run on a clean VM with a real match reaching the portal
- [ ] Portal UI fixes (layout, mobile nav), ESLint and tests for `fraghub-web`
- [ ] Route tests for the API to raise coverage
- [ ] Portal redesign (player hub, match pages)
- [ ] `v1.0.0` once all of the above holds

## Documentation

| Doc | Purpose |
|---|---|
| [CHANGELOG.md](CHANGELOG.md) | Version history |
| [CONTRIBUTING.md](CONTRIBUTING.md) | How to contribute |
| [SECURITY.md](SECURITY.md) | Reporting vulnerabilities, deployment notes |
| [AGENTS.md](AGENTS.md) | Guide for coding agents (and humans): layout, checks, rules |
| [docs/STRUCTURE.md](docs/STRUCTURE.md) | Repository layout |
| [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) | Installer deployment guide (Portuguese) |
| [docs/adr/](docs/adr/) | Architecture Decision Records |
| [docs/architecture/](docs/architecture/) | C4 context and container notes |
| [docs/dev/](docs/dev/) | Historical specs and plans (Spec-Driven Development) |

## Contributing

Issues and PRs are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) first.

## License

GNU General Public License v3.0. See [LICENSE](LICENSE).

## Author

**Guilherme Cordeiro** ([@ghcordeiro](https://github.com/ghcordeiro))

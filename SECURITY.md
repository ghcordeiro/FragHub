# Security

## Reporting a vulnerability

Do not open a public issue. Use GitHub's private reporting
(**Security → Report a vulnerability**) on this repository.

## Supported versions

Only the latest release on `main` gets security fixes.

## What to know when you deploy

- **Secrets** live in `~/.fraghub/installer/effective.env` (mode 0600) and in each service's
  `.env`. They are generated at install time. Never commit them and never paste them in issues.
- **`install.sh --config <file>`** runs the file with `source`. Treat it as a shell script:
  only use a file you wrote.
- **SysAdmin panel** (`services/fraghub-sysadmin`, optional, installed by
  `scripts/installer/sysadmin-setup.sh`):
  - listens on `127.0.0.1` only; Nginx exposes it to private LAN ranges;
  - every API route needs the token in `SYSADMIN_TOKEN` (generated at install, 64 hex chars).
    Browser: any user name plus the token as password. Scripts: `Authorization: Bearer <token>`;
  - `X-Forwarded-For` is trusted only from a loopback proxy (`SYSADMIN_TRUST_PROXY=loopback`);
  - sudo is limited to exact `systemctl start|stop|restart <service>` lines. LinuxGSM updates and
    plugin reinstall run as the panel user, never as root.
  - Do not put the panel behind a public tunnel (Cloudflare Tunnel, ngrok, Funnel).
- **Game server**: the RCON port (27015/tcp) is not opened to the internet; use an SSH tunnel. Skins (WeaponPaints) are off by default because
  they break Valve's server guidelines and can get the GSLT banned.

# FragHub — Estrutura do repositório

```
FragHub/
├── scripts/
│   ├── installer/            # Instalador interativo (Ubuntu LTS). Entry point: install.sh
│   │   ├── lib/              # Funções compartilhadas
│   │   └── sql/              # Migrações versionadas (database/, plugins-cs2/, plugins-csgo/)
│   ├── lib/                  # Helpers dos scripts de operação
│   ├── ci/                   # Scripts usados pelo CI
│   ├── dev/                  # Utilitários de desenvolvimento (deploy-local.sh)
│   ├── upgrade.sh            # Upgrade com backup, migração e rollback
│   ├── plugin-update-cs2.sh  # Atualização de plugins CS2
│   ├── cs2-update-monitor.sh
│   └── onboard-client.sh     # Gera clients/<nome>.env para install.sh --config
├── services/
│   ├── fraghub-api/          # API HTTP (Express, TypeScript, Knex, MariaDB)
│   └── fraghub-sysadmin/     # Painel de administração do servidor (Express + React)
├── fraghub-web/              # Portal web (React, Vite, TypeScript)
├── plugins/
│   ├── cs2/                  # CounterStrikeSharp (C#): fraghub-tags, fraghub-x1draft
│   └── csgo/                 # SourceMod (SourcePawn): fraghub-tags
├── deploy/
│   └── game-night/           # Servidor CS2 privado com MatchZy via Docker
├── tests/
│   └── installer/            # Testes BATS e planos de teste do instalador
├── clients/                  # Configs por cliente (*.env, gitignored)
├── docs/
│   ├── adr/                  # Architecture Decision Records
│   ├── architecture/         # Notas C4 (contexto L1, containers L2)
│   ├── dev/
│   │   ├── specs/            # Artefatos SDD: constitution, roadmap, specs por feature
│   │   └── planning/         # Planos e resumos por fase (histórico)
│   ├── DEPLOYMENT.md
│   └── STRUCTURE.md          # Este arquivo
├── .github/                  # CI, release, dependabot, templates
├── AGENTS.md                 # Guia para agentes de código
├── CLAUDE.md                 # Aponta para AGENTS.md
├── config.example.env        # Exemplo de config não interativa do instalador
├── CHANGELOG.md
├── CONTRIBUTING.md
├── SECURITY.md
├── LICENSE
└── README.md
```

`docs/dev/` guarda o histórico de Spec-Driven Development do projeto. É registro interno, não
documentação de usuário final.

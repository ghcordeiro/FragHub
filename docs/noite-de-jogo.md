# Noite de jogo: CS2 sob demanda

O servidor de CS2 dos amigos roda numa VM da Oracle (São Paulo) que fica **desligada** e liga quando alguém pede.
Com a VM parada, a Oracle cobra só o disco. Como montar o servidor: [`deploy/game-night/README.md`](../deploy/game-night/README.md).

## Quem liga

Só quem tem o papel **organizador** (ou admin). Duas formas:

- **Portal:** página **Noite de jogo** (`/noite`). Mostra o estado (desligado, ligando, online com N jogadores),
  o `connect` para copiar e os botões Ligar/Desligar. A senha do servidor só aparece para quem está logado.
- **TeamSpeak:** entrar no canal **▶ Ligar servidor** (ou **■ Desligar servidor**). O servidor liga, você recebe
  uma mensagem privada com o `connect` e volta para o canal onde estava (ou Home). Só o grupo **Organizador**
  consegue entrar nesses canais (join power).

Depois de ligar, o jogo leva de 2 a 5 minutos para aceitar conexões (mais, se a Valve soltou update).

## Regras automáticas

- Desliga sozinho depois de **30 min sem ninguém jogando** (contagem pelo A2S, sem bots).
- No máximo **6 h ligado por dia** (fuso de São Paulo). Passou disso, desliga e não liga de novo até o dia seguinte.
- Toda vez que liga ou desliga, o Guilherme recebe um aviso no Telegram com quem foi.

## Como funciona

```
Portal ──> fraghub-api ──(Bearer)──> fraghub-power (lab, namespace fraghub) ──> API da OCI (START/SOFTSTOP)
TeamSpeak <──(WebQuery: lista, move, mensagem)── fraghub-power ──(A2S UDP 27015)──> VM do CS2
Admin → Plugin Config ──> fraghub-api ──> fraghub-power ──(TCP 8090, rede privada, Bearer)──> agente da VM ──> arquivo + RCON
WeaponPaints da VM ──(TCP 3306, rede privada)──> fraghub-mariadb do lab (banco fraghub_skins) <── fraghub-api (/api/skins)
```

- `fraghub-power` mora no repo de infra do lab (não neste repo): um arquivo Node sem dependências, com endpoints
  `GET /status`, `POST /ligar`, `POST /desligar` só dentro do cluster e protegidos por token.
- Ele usa um usuário da Oracle que só pode ler e ligar/desligar **essa** instância.
- A API do FragHub chama o serviço com `GAME_NIGHT_POWER_URL` e `GAME_NIGHT_POWER_TOKEN`. Sem as duas, as rotas
  `/api/game-night/*` respondem 503.

- **Plugin Config** (Admin → Config. de plugins): a API repassa `GET/PUT /api/admin/servers/cs2/config/:plugin` ao
  `fraghub-power` (`/config/:plugin`), que só fala com a VM se ela estiver `RUNNING` (desligada: 409 e a tela diz
  "Ligue o servidor para editar"; ligando: 503). Na VM, o `agente.mjs` tem a lista fixa de arquivos (MatchZy,
  CS2-SimpleAdmin, WeaponPaints), esconde as chaves de banco e aplica pelo RCON. Detalhes e o que o `pre.sh` regrava:
  [`deploy/game-night/README.md`](../deploy/game-night/README.md#plugin-config-pelo-portal).
- **Skins** num banco só (`fraghub_skins` no MariaDB do lab): o jogador escolhe no portal e toda VM de jogo lê o
  mesmo banco. Ver [`deploy/game-night/README.md`](../deploy/game-night/README.md#skins-banco-central-no-lab).

## Rotas da API

| Rota | Quem | O que faz |
|---|---|---|
| `GET /api/game-night/status` | qualquer um | estado, jogadores, mapa, `connect` (com senha só se logado), `podeControlar` |
| `POST /api/game-night/ligar` | organizador, admin | liga a VM (429 se o teto do dia acabou) |
| `POST /api/game-night/desligar` | organizador, admin | desliga a VM |

## Tarefas do admin

- **Marcar organizador no portal:** Admin → Players → coluna Role → `organizador`. A pessoa precisa entrar de novo
  (o papel vai no token).
- **Marcar organizador no TeamSpeak:** dar o grupo de servidor **Organizador** à pessoa (clique direito → Grupos de
  servidor, ou WebQuery `servergroupaddclient?sgid=<id do Organizador>&cldbid=<id>`). Admin já entra por padrão.

## Pendências

- **API do FragHub em produção:** hoje ela não roda em lugar nenhum. Quando rodar no lab, `GAME_NIGHT_POWER_URL` é
  `http://fraghub-power.fraghub.svc` e o token vem do mesmo segredo do serviço. Fora do cluster, precisa de rota
  protegida (Cloudflare Access) antes.
- **Webhook do MatchZy e voz por time:** dependem da API rodando. O MatchZy da VM precisa de
  `matchzy_remote_log_url "<API>/api/matches/webhook"`, `matchzy_remote_log_header_key "x-fraghub-secret"` e `matchzy_remote_log_header_value` com o `WEBHOOK_SECRET` (no `config_override.cfg`, gerado pelo `pre.sh` para não ir segredo ao Git), e a API precisa de
  `TS_WEBQUERY_URL`/`TS_WEBQUERY_API_KEY` para mover os times no TeamSpeak.

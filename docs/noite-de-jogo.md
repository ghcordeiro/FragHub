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
Admin → Servidores ──> fraghub-api ──> fraghub-power ──> OCI (ligar/desligar) | agente da VM (RCON, reiniciar)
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
- **Servidores** (Admin → Servidores): com `GAME_NIGHT_POWER_URL`, a lista tem só o CS2 da VM, com o estado real do
  `fraghub-power` (desligado, ligando, online, desligando), jogadores/máximo e mapa pelo A2S e uptime desde o
  `ligadoEm` do power (sem coluna quando nada está ligado). Os botões seguem o estado: desligado só **Ligar**; ligando
  só **Desligar**; online **Reiniciar** e **Desligar**, os dois com diálogo de confirmação. Enquanto liga ou desliga, a
  página consulta a cada 5 s (30 s parada).
  - **Ligar/Desligar:** `POST /ligar` e `/desligar` do power, o mesmo caminho do TeamSpeak e da página Noite de jogo
    (teto do dia, aviso no Telegram, `quem` = `portal:<nome>`), e auditoria `server_start`/`server_stop`.
  - **Reiniciar:** `POST /reiniciar` do power → `POST /reiniciar` do agente, que manda `quit` pelo RCON; o
    `restart: unless-stopped` do compose sobe o container `cs2` de novo (1 a 3 min, com o update da Valve se houver).
    Sem socket do Docker no agente (seria root na VM). Só com a VM `RUNNING` (senão 409).
  - **Console RCON:** a API valida com a allowlist (`config/rconAllowlist.ts`) e repassa ao `POST /rcon` do power
    (só forma e tamanho) → `POST /rcon` do agente, que confere de novo a mesma allowlist e executa no RCON local
    (`127.0.0.1:27015`). VM desligada: 409 e o console fica desabilitado com aviso. Auditoria `rcon_command`.
  - Sem `GAME_NIGHT_POWER_URL` (instalador avulso), a página continua como antes (systemd/RCON locais, ainda simulados
    no código) e o CS:GO só aparece com `RCON_PASSWORD_CSGO` definido.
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

## Partidas e ao vivo (webhook do MatchZy)

O MatchZy da VM manda os eventos da partida para `POST /api/matches/webhook` da API pela URL pública do portal
(Cloudflare Tunnel; o host tem Access em bypass, quem protege é o header `x-fraghub-secret` = `WEBHOOK_SECRET`).
Não usa o LPG: a API não fica exposta no IP do nó e a VM só precisa de HTTPS de saída. Detalhes de configuração na
seção "Webhook do portal" do [README do game-night](../deploy/game-night/README.md).

- `round_end` alimenta `GET /api/live` (placar, rodada, histórico de rodadas, jogadores com K/D/A/HS). O MatchZy não
  manda o nome do mapa: a API pega do estado da VM (A2S, pelo fraghub-power) uma vez por mapa.
- `map_result` grava a partida (`matches` + `stats`) e roda o ELO. O MatchZy 0.9.x manda esse evento sem jogadores;
  as estatísticas vêm do último `round_end` do mesmo mapa (se a API reiniciar no meio do mapa, a partida é gravada
  sem jogadores e sem ELO). Jogador é casado com usuário do portal pelo SteamID64 (`users.steam_id`, conta Steam
  vinculada). Quem não tem conta vira **jogador sombra** (`users.shadow = 1`, email `steam_<id>@steam.local`, senha
  aleatória, nome do jogo e depois nome/foto da Steam): entra no ELO e no ranking. Banido continua sem `user_id`.
- Sombra que entra pelo **login Steam** cai na mesma conta (busca por `steam_id`) e deixa de ser sombra. Quem tem conta
  por email/Google e **vincula** a Steam de um sombra absorve ele: stats, `elo_history`, fila, bans e o ELO passam
  para a conta; o sombra não é apagado (fica sem `steam_id`, email `steam_<id>+mesclado<id>@steam.local` e marcado
  como banido com o motivo "Conta sombra mesclada na conta #N", fora das listagens). Steam de quem já entrou no
  portal continua dando `steam_taken`.
- `series_end` limpa o ao vivo e devolve o time ao canal do lobby no TeamSpeak.
- O resto (`player_death`, `bomb_*`, `going_live`...) é aceito e ignorado. O rate limit do webhook é 600/min.
- Só há eventos com partida rodando: depois de todos darem `.ready` (ou admin `.start`/`matchzy_loadmatch`). No
  aquecimento o portal não mostra nada ao vivo.

## Pendências

- **API do FragHub em produção:** hoje ela não roda em lugar nenhum. Quando rodar no lab, `GAME_NIGHT_POWER_URL` é
  `http://fraghub-power.fraghub.svc` e o token vem do mesmo segredo do serviço. Fora do cluster, precisa de rota
  protegida (Cloudflare Access) antes.
- **Voz por time:** a API precisa de `TS_WEBQUERY_URL`/`TS_WEBQUERY_API_KEY` para mover os times no TeamSpeak
  (o `knife_start` vem do plugin fraghub-voice; o fim da série vem do webhook do MatchZy).

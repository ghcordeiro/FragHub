# Voz por time no TeamSpeak - Especificacao da Feature

## Summary
Todo mundo espera num canal "Lobby" do TeamSpeak. Quando o MatchZy começa o round faca, o FragHub
move cada jogador para o canal do seu time ("Time A" / "Time B"). No fim da série, todos voltam ao
Lobby. Desligado por padrão; sem config nada muda. Interface pequena (`VoiceProvider`) para o
Discord entrar depois sem retrabalho.

## Fluxo
1. O FragHub divide os times (snake draft por ELO, `queueService.balanceTeams`) e os jogadores entram
   no servidor de CS nos lados do time.
2. O MatchZy começa o round faca e executa `cfg/MatchZy/knife_override.cfg`, gravado pelo instalador
   com `fraghub_knife_start "<url do webhook>" "<segredo>"`.
3. O plugin `plugins/cs2/fraghub-voice` (CounterStrikeSharp) junta os jogadores em CT/TR e faz
   `POST /api/matches/webhook` com `{"event":"knife_start","players":[{steamid,name,side}]}` e o
   header `x-fraghub-secret` (mesmo segredo do webhook do MatchZy).
4. A API responde 200 na hora e, em segundo plano, move cada jogador: CT no faca → "Time A",
   TR no faca → "Time B". O canal acompanha o time a partida toda (a troca de lado no intervalo não
   muda nada).
5. No `series_end` do MatchZy, quem está em "Time A" ou "Time B" volta ao Lobby. Numa MD3 o time
   segue no canal entre um mapa e outro.

## Requisitos

### VOICE-REQ-001 - Interface de voz
`VoiceProvider` com `garantirCanais(nomes)`, `jogadoresConectados()` e `mover(cliente, canalId)`
(`services/fraghub-api/src/services/voiceService.ts`). Implementação TeamSpeak 6 pela WebQuery HTTP
(`teamspeakVoice.ts`). Discord fica para depois: só precisa implementar a mesma interface.

### VOICE-REQ-002 - Configuração
Liga quando `TS_WEBQUERY_URL` e `TS_WEBQUERY_API_KEY` estão no `.env` da API. Opcionais:
`TS_SERVER_ID` (1), `TS_CHANNEL_LOBBY` (Lobby), `TS_CHANNEL_TEAM_A` (Time A), `TS_CHANNEL_TEAM_B`
(Time B). Canais que faltam são criados (permanentes). A chave da WebQuery precisa de scope
`write` (`apikeyadd scope=write lifetime=0`); não precisa de `manage`.

### VOICE-REQ-003 - Vínculo jogador ↔ TeamSpeak
Campo `users.teamspeak_uid` (migração 012; VARCHAR(255) desde a 013, UIDs separados por vírgula),
editável em `PATCH /api/players/me` (`{"teamspeakUids": ["<uid>", ...]}`, até 5, sem repetir; `[]`
ou `null` desvincula) e na página de perfil. Cada computador tem sua identidade, então o jogador
pode cadastrar um UID por computador; casa o que estiver conectado. O UID é o
identificador da identidade do cliente (base64: 28 caracteres no TS3, 44 no TS6), estável mesmo se o
apelido mudar. Sem UID, casa pelo apelido do TeamSpeak igual (sem diferenciar maiúsculas) ao nome
no FragHub ou ao nome no jogo, só se um único cliente tiver esse apelido. Com UID salvo e cliente
desconectado, não tenta apelido.

### VOICE-REQ-004 - Nunca derruba a partida
Jogador fora do TeamSpeak é ignorado e aparece no log (`foraDoTeamSpeak`). Falha ao mover um não
para os outros. TeamSpeak fora do ar, chave errada ou timeout (5 s) geram um `WARN` e a partida
segue. O webhook responde antes de falar com o TeamSpeak.

### VOICE-REQ-005 - Segurança
`knife_start` exige o mesmo `x-fraghub-secret` do webhook do MatchZy; payload validado (SteamID64,
lado `ct`/`t`, até 64 jogadores). O `knife_override.cfg` é gravado com modo 600. A WebQuery não
deve ter porta pública: use rede privada (tailnet, VPN ou túnel SSH).

## Fora do escopo
- Discord.
- Mover quem entra no meio da partida (só o snapshot do round faca).
- Partida sem round faca (`never_knife`): ninguém é movido.
- Deploy de noite de jogo em Docker (`deploy/game-night`): não roda a API do FragHub.

## Validação
- Vitest com TeamSpeak de mentira: times do `balanceTeams` → cada jogador no canal certo; jogador
  ausente ignorado; falha num movimento não para os outros; TeamSpeak fora do ar não lança; sem
  config nada acontece; WebQuery (URL, header, criação só do que falta, query client filtrado,
  erro 770 tratado como ok). Rota `knife_start`: 200, 400 e 401.
- BATS: `knife_override.cfg` com o comando, modo 600, segredo curto recusado.
- 14/12/2026, TeamSpeak 6 do lab (WebQuery por túnel SSH, chave `write`): criar/listar canais
  (idempotente), partida simulada de 10 jogadores sem ninguém vinculado (todos em
  `foraDoTeamSpeak`, nenhum cliente real movido), volta ao Lobby com canais vazios, e TeamSpeak
  fora do ar (WARN, sem exceção). Canais de teste apagados. Mover um cliente real ainda não foi
  testado (sem jogadores conectados para teste).

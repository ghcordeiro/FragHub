# ADR 0009 — Voz por time no TeamSpeak pela WebQuery

## Status

Aceite (2026-12-14).

## Contexto

Os amigos jogam com voz num TeamSpeak 6. O pedido: todos no Lobby, cada um vai para o canal do seu
time quando começa o round faca e volta ao Lobby no fim. O MatchZy não manda evento de início do
round faca pelo remote log (só `round_start` com a partida já live), mas executa
`cfg/MatchZy/knife_override.cfg` ao começar o faca (desde a 0.9.x).

## Decisão

1. **Gatilho:** plugin CounterStrikeSharp `fraghub-voice` com o comando de servidor
   `fraghub_knife_start <url> <segredo>`, chamado pelo `knife_override.cfg`. Manda os jogadores e
   o lado de cada um para `POST /api/matches/webhook` (`event: knife_start`), com o mesmo header
   `x-fraghub-secret` do MatchZy. O plugin não tem config própria.
2. **Time = lado no round faca** (CT → Time A, TR → Time B). É quem joga junto de verdade; os times
   do balanceamento chegam ao canal porque é com eles que os jogadores entram no servidor.
3. **TeamSpeak pela WebQuery HTTP** (`/<sid>/<comando>`, header `x-api-key`), chave com scope
   `write`. Atrás de uma interface `VoiceProvider` para o Discord entrar depois.
4. **Vínculo pelo UID da identidade** (`users.teamspeak_uid`), com apelido como reserva. O apelido
   sozinho quebra com nomes repetidos ou trocados; o UID é estável.
5. **Volta ao Lobby no `series_end`**, movendo quem está nos canais dos times (inclusive quem entrou
   por conta própria).
6. **Falha de voz nunca falha a partida:** fire-and-forget com log.

## Consequências

- Precisa da DLL `fraghub-voice` no servidor (instalador copia) e do `knife_override.cfg`
  (instalador grava).
- Sem round faca, ninguém é movido.
- A WebQuery deve ficar em rede privada; a API precisa alcançá-la (tailnet, VPN ou túnel).

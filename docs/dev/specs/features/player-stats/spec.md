# Estatísticas de jogador e de partida

## Objetivo

Perfil do jogador, placar da partida e ranking com os números que uma plataforma de CS2 mostra (K/D, ADR, HS%,
win rate, rating, sequência, desempenho por mapa, multi-kills, clutches), calculados no servidor a partir do que o
MatchZy manda.

## De onde vem cada dado

MatchZy 0.9.3 manda no `round_end` (MatchData.cs, preenchido em Utility.cs `GetPlayerStatsDict`) as estatísticas
acumuladas do mapa por jogador. O `map_result` chega sem jogadores; a API usa o último `round_end` (estado ao vivo).

| Campo do MatchZy | Coluna em `stats` | Uso |
|---|---|---|
| kills, deaths, assists, headshot_kills, mvp, score | já existiam | K/D, K/R, HS%, MVPs |
| damage | `damage` | ADR = dano / rodadas |
| utility_damage, enemies_flashed | `utility_damage`, `enemies_flashed` | utilitária |
| 2k, 3k, 4k, 5k | `kills_2k` … `kills_5k` | multi-kills |
| 1v1, 1v2 | `clutch_1v1`, `clutch_1v2` | clutches vencidos |
| winner.team de cada `round_end` | `matches.round_history` | linha do tempo das rodadas |

Fora de propósito: `kast`, `1k`, `first_kills_*`, `first_deaths_*`, `trade_kills`, `1v3`–`1v5`, `team_kills`,
`suicides`, `flash_assists` — o MatchZy 0.9.3 manda 0 fixo (TODO no código dele). Sem KAST e sem entry kills até o
MatchZy preencher.

Rodadas do mapa = `team1_score + team2_score`. Partida gravada antes da migração 016 fica com `NULL` nas colunas
novas e a tela mostra "—" (nunca 0 inventado). `round_history` só é gravado quando o número de rodadas bate com o
placar (API reiniciada no meio do mapa deixa a sequência furada).

## Cálculos (services/fraghub-api/src/services/playerStatsService.ts)

- K/D = kills / mortes (sem mortes = kills); K/R = kills / rodadas; HS% = headshots / kills.
- ADR da carreira = dano somado / rodadas das partidas que têm dano.
- Win rate = vitórias / partidas (empate conta como não-vitória). Resultado = time do jogador em `stats.team`
  contra `matches.winner`.
- Sequência atual = resultados iguais seguidos a partir da partida mais recente.
- Rating FragHub e ELO: ver [LEVELS.md](../../project/LEVELS.md).

## Rotas

- `GET /api/players/:id/stats` — carreira, sequência, forma (últimas 5), multi-kills, clutches, por mapa.
- `GET /api/players/:id/matches` — partidas do jogador com resultado, placar do lado dele, ADR, rating e variação
  de ELO (base + desempenho).
- `GET /api/players/:id/elo-history` — últimas 50 variações, da mais antiga para a mais nova, com mapa e componentes.
- `GET /api/matches/:id` — placar por jogador (+/-, ADR, HS%, rating, ELO) e `roundHistory`.
- `GET /api/players` — ranking só com quem tem pelo menos uma partida; vitórias, derrotas e partidas reais.

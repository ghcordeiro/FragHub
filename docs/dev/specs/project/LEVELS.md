# Sistema de Níveis FragHub

Escala própria do FragHub: 10 níveis derivados do ELO, em 5 faixas com nome. Fonte da verdade:
`services/fraghub-api/src/utils/elo.ts` (o portal só dá a cor; o plugin `fraghub-tags` mostra o número).

## Tabela de níveis

| Nível | ELO mínimo | Faixa | Tag in-game |
|-------|------------|-------|-------------|
| 1 | 0 | Recruta | `[1]` |
| 2 | 800 | Recruta | `[2]` |
| 3 | 875 | Soldado | `[3]` |
| 4 | 950 | Soldado | `[4]` |
| 5 | 1000 | Combatente | `[5]` |
| 6 | 1050 | Combatente | `[6]` |
| 7 | 1125 | Veterano | `[7]` |
| 8 | 1200 | Veterano | `[8]` |
| 9 | 1300 | Comandante | `[9]` |
| 10 | 1450 | Comandante | `[10]` |

Quem chega entra com **1000 ELO = nível 5**, no meio da escala: sobe ou desce em degraus de 50 a 75 pontos perto do
início (3 a 5 vitórias com K = 30) e mais largos no topo.

## Cálculo de ELO

`services/fraghub-api/src/services/eloService.ts` (`computeMatchElo`). Variação = base do time + desempenho.

- **Base (igual para o time):** Elo padrão pela média de ELO dos dois times, `K · placar · (resultado − esperado)`,
  com `esperado = 1 / (1 + 10^((média adversária − média própria) / 400))`. `K = ELO_K` (padrão 30). O placar pesa
  pouco: `0.9 + 0.2 · min(|diferença|, 13) / 13` (13-11 ≈ 0.93, 13-2 ≈ 1.07). Times iguais: ±15.
- **Desempenho (do jogador):** impacto na partida contra a média dos jogadores da partida,
  `relativo = clamp(1.5 · (impacto − média) / média, −1, 1)`, ajuste = `round(|base| · 0.5 · relativo)`. No máximo
  ±50% da base: vencedor sempre ganha, perdedor sempre perde.
- **Impacto:** Rating FragHub da partida + 0.5·assists/rodada + 0.5·MVPs/rodada +
  (2·3K + 3·4K + 5·ACE + 2·clutch 1v1 + 3·clutch 1v2) / (10·rodadas). HS% fica de fora (as kills já contam).
- Empate não mexe no ELO. `elo_history` guarda `change`, `base_change` e `performance_change`.
- Recalcular tudo do zero com a regra atual (reexecutável, não apaga nada): `npm run elo:recalcular` na imagem da API.

## Rating FragHub

Não é o rating da HLTV. Média ponderada contra um jogador médio de CS2 (1.00 = médio), por rodada do mapa:

- com dano: `0.40·(KPR/0.68) + 0.20·(sobrevivência/0.32) + 0.40·(ADR/75)`
- sem dano (partidas antigas): `0.65·(KPR/0.68) + 0.35·(sobrevivência/0.32)`

KPR = kills/rodada, sobrevivência = 1 − mortes/rodada, ADR = dano/rodada; rodadas = placar somado do mapa.

## Tags especiais

Tags especiais **sobrepõem** o nível numérico:

| Role | Tag | Prioridade |
|------|-----|------------|
| Admin | `[ADMIN]` | Sempre mostra, ignora nível |
| Moderador | `[MOD]` | Sempre mostra, ignora nível |
| VIP | `[VIP]` | Opcional, jogador escolhe |

## Exemplo de scoreboard

```
[ADMIN] ghcordeiro      24  8  5  53
[6]     xNightmare      18 12  3  39
[9]     ProPlayer       22  6  4  48
[3]     NewbieCS         5 16  2  12
[---]   SemConta         3 18  1   7
```

## Cores no chat (CS2)

| Níveis | Cor do nome |
|--------|-------------|
| 1-3 | Verde |
| 4-6 | Amarelo |
| 7-8 | Laranja |
| 9-10+ | Vermelho |
| ADMIN | Roxo |

## Decay (opcional, v2.0)

- Inatividade > 30 dias: -25 ELO/semana
- Máximo decay: até o ELO mínimo do nível atual -1
- Jogar 1 partida reseta o timer

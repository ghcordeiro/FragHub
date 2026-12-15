-- Migration 016: estatísticas por jogador que o MatchZy 0.9.3 manda no round_end (MatchData.cs / Utility.cs
-- GetPlayerStatsDict) e a sequência de rodadas do mapa.
-- NULL = partida gravada antes desta migração (ou fonte que não manda o campo): a tela mostra "—", nunca 0 inventado.
-- Fora daqui de propósito: kast, 1k, first_kills/deaths, trade_kills e 1v3+ (o MatchZy 0.9.3 manda 0 fixo).

ALTER TABLE stats
  ADD COLUMN IF NOT EXISTS damage          INT UNSIGNED      NULL DEFAULT NULL COMMENT 'Dano total no mapa',
  ADD COLUMN IF NOT EXISTS utility_damage  INT UNSIGNED      NULL DEFAULT NULL COMMENT 'Dano de granadas',
  ADD COLUMN IF NOT EXISTS enemies_flashed SMALLINT UNSIGNED NULL DEFAULT NULL COMMENT 'Inimigos cegados',
  ADD COLUMN IF NOT EXISTS kills_2k        SMALLINT UNSIGNED NULL DEFAULT NULL COMMENT 'Rodadas com 2 kills',
  ADD COLUMN IF NOT EXISTS kills_3k        SMALLINT UNSIGNED NULL DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS kills_4k        SMALLINT UNSIGNED NULL DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS kills_5k        SMALLINT UNSIGNED NULL DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS clutch_1v1      SMALLINT UNSIGNED NULL DEFAULT NULL COMMENT '1v1 vencidos',
  ADD COLUMN IF NOT EXISTS clutch_1v2      SMALLINT UNSIGNED NULL DEFAULT NULL COMMENT '1v2 vencidos';

-- Vencedor de cada rodada, em ordem: ["team1","team2",...]. Só gravado quando bate com o placar do mapa.
ALTER TABLE matches
  ADD COLUMN IF NOT EXISTS round_history JSON NULL DEFAULT NULL;

-- ELO por desempenho (eloService.computeMatchElo): change = base_change (do time) + performance_change (do jogador).
-- NULL nas linhas antigas até o recálculo (npm run elo:recalcular).
ALTER TABLE elo_history
  ADD COLUMN IF NOT EXISTS base_change        INT NULL DEFAULT NULL COMMENT 'Parte do time (Elo pela média dos times)',
  ADD COLUMN IF NOT EXISTS performance_change INT NULL DEFAULT NULL COMMENT 'Ajuste pelo desempenho na partida';

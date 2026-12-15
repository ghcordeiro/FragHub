import { Knex } from 'knex';
import { loadEnv } from '../config/env';
import { levelFromEloRating } from '../utils/elo';
import { fraghubRating } from './playerStatsService';
import logger from '../logger';

/**
 * ELO por desempenho. Variação do jogador = base do time + ajuste individual.
 *
 * Base (igual para o time todo): Elo padrão pela média de ELO de cada time,
 *   base = K · placar · (resultado − esperado), esperado = 1 / (1 + 10^((médiaAdversária − médiaPrópria) / 400)),
 *   placar = 0.9 + 0.2 · min(|diferença de rodadas|, 13) / 13  (13-11 ≈ 0.93, 13-2 ≈ 1.07).
 *   Times iguais com K = 30: ±15 × placar. Vencedor tem base ≥ +1 e perdedor ≤ −1.
 *
 * Desempenho: impacto do jogador contra a média de impacto dos jogadores da partida (o lobby),
 *   relativo = clamp(1.5 · (impacto − médiaDoLobby) / médiaDoLobby, −1, 1), ajuste = round(|base| · 0.5 · relativo)
 *   (um terço acima da média do lobby já dá o ajuste máximo).
 *   Ou seja, no máximo ±50% da base: vencedor sempre ganha e perdedor sempre perde; quem joga muito no time que
 *   perdeu perde menos, quem joga pouco no time que ganhou ganha menos.
 *
 * Impacto = Rating FragHub da partida (kills, mortes e ADR por rodada) + 0.5·assists/rodada + 0.5·MVPs/rodada
 *   + (2·3K + 3·4K + 5·ACE + 2·clutch 1v1 + 3·clutch 1v2) / (10·rodadas). HS% fica de fora: as kills já contam.
 */

export interface EloChange {
  userId: string;
  displayName?: string;
  eloBefore: number;
  eloAfter: number;
  change: number;
  base: number;
  performance: number;
  result: 'win' | 'loss';
}

export type EloPlayer = {
  userId: number | null; // null = sem conta (banido): entra na média do lobby, não muda ELO
  team: 'team1' | 'team2';
  elo: number;
  kills: number;
  deaths: number;
  assists: number;
  mvps: number;
  damage: number | null;
  kills3k: number | null;
  kills4k: number | null;
  kills5k: number | null;
  clutch1v1: number | null;
  clutch1v2: number | null;
};

export type EloMatch = { winner: 'team1' | 'team2'; team1Score: number; team2Score: number };

export type EloResult = {
  userId: number;
  team: 'team1' | 'team2';
  result: 'win' | 'loss';
  eloBefore: number;
  eloAfter: number;
  change: number;
  base: number;
  performance: number;
};

export const DEFAULT_ELO = 1000;

export function expectedScore(ownAvg: number, oppAvg: number): number {
  return 1 / (1 + Math.pow(10, (oppAvg - ownAvg) / 400));
}

export function marginFactor(team1Score: number, team2Score: number): number {
  return 0.9 + (0.2 * Math.min(Math.abs(team1Score - team2Score), 13)) / 13;
}

export function teamBase(ownAvg: number, oppAvg: number, won: boolean, margin: number, k: number) {
  const base = Math.round(k * margin * ((won ? 1 : 0) - expectedScore(ownAvg, oppAvg)));
  return won ? Math.max(1, base) : Math.min(-1, base);
}

export function impactScore(p: EloPlayer, rounds: number): number {
  const r = Math.max(1, rounds);
  const n = (v: number | null) => v ?? 0;
  const multi =
    2 * n(p.kills3k) +
    3 * n(p.kills4k) +
    5 * n(p.kills5k) +
    2 * n(p.clutch1v1) +
    3 * n(p.clutch1v2);
  return (
    (fraghubRating(p.kills, p.deaths, r, p.damage) ?? 0) +
    (0.5 * p.assists) / r +
    (0.5 * p.mvps) / r +
    multi / (10 * r)
  );
}

/** Variação de ELO de cada jogador com conta numa partida com vencedor. */
export function computeMatchElo(match: EloMatch, players: EloPlayer[], k: number): EloResult[] {
  const rounds = match.team1Score + match.team2Score;
  const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
  const ranked = players.filter((p) => p.userId != null);
  const eloAvg = {
    team1: avg(ranked.filter((p) => p.team === 'team1').map((p) => p.elo)),
    team2: avg(ranked.filter((p) => p.team === 'team2').map((p) => p.elo)),
  };
  const margin = marginFactor(match.team1Score, match.team2Score);
  const impacts = players.map((p) => impactScore(p, rounds));
  const lobby = avg(impacts);
  return players.flatMap((p, i) => {
    if (p.userId == null) return [];
    const won = p.team === match.winner;
    const opp = p.team === 'team1' ? 'team2' : 'team1';
    const base = teamBase(eloAvg[p.team], eloAvg[opp], won, margin, k);
    const rel = lobby > 0 ? Math.max(-1, Math.min(1, (1.5 * (impacts[i] - lobby)) / lobby)) : 0;
    const raw = base + Math.round(Math.abs(base) * 0.5 * rel);
    const change = won ? Math.max(1, raw) : Math.min(-1, raw);
    return [
      {
        userId: p.userId,
        team: p.team,
        result: won ? 'win' : 'loss',
        eloBefore: p.elo,
        eloAfter: Math.max(0, p.elo + change),
        change,
        base,
        performance: change - base,
      } satisfies EloResult,
    ];
  });
}

export function getLevelFromElo(elo: number): number {
  return levelFromEloRating(elo) ?? 1;
}

type EloStatsRow = Omit<EloPlayer, 'elo'> & { displayName: string | null };

async function loadEloStats(knex: Knex, matchId: number | string): Promise<EloStatsRow[]> {
  const rows = (await knex('stats as s')
    .leftJoin('users as u', 'u.id', 's.user_id')
    .where('s.match_id', matchId)
    .whereIn('s.team', ['team1', 'team2'])
    .select(
      's.user_id as userId',
      'u.display_name as displayName',
      's.team',
      's.kills',
      's.deaths',
      's.assists',
      's.mvps',
      's.damage',
      's.kills_3k as kills3k',
      's.kills_4k as kills4k',
      's.kills_5k as kills5k',
      's.clutch_1v1 as clutch1v1',
      's.clutch_1v2 as clutch1v2',
    )) as Record<string, unknown>[];
  const n = (v: unknown) => Number(v ?? 0);
  const nn = (v: unknown) => (v == null ? null : Number(v));
  return rows.map((r) => ({
    userId: nn(r.userId),
    displayName: (r.displayName as string | null) ?? null,
    team: r.team as 'team1' | 'team2',
    kills: n(r.kills),
    deaths: n(r.deaths),
    assists: n(r.assists),
    mvps: n(r.mvps),
    damage: nn(r.damage),
    kills3k: nn(r.kills3k),
    kills4k: nn(r.kills4k),
    kills5k: nn(r.kills5k),
    clutch1v1: nn(r.clutch1v1),
    clutch1v2: nn(r.clutch1v2),
  }));
}

function bothTeamsRanked(rows: EloStatsRow[]): boolean {
  return (['team1', 'team2'] as const).every((t) =>
    rows.some((r) => r.team === t && r.userId != null),
  );
}

export async function updatePlayerEloOnMatch(
  matchId: string,
  _matchData: unknown,
  knex: Knex,
): Promise<EloChange[]> {
  try {
    const existingHistory = await knex('elo_history').where('match_id', matchId).limit(1);
    if (existingHistory.length > 0) {
      logger.info(`[ELO] Match ${matchId} already processed; skipping (idempotent)`);
      return [];
    }

    const match = await knex('matches').where('id', matchId).first();
    if (!match) {
      logger.warn(`[ELO] Match ${matchId} not found in DB; skipping`);
      return [];
    }
    if (match.winner !== 'team1' && match.winner !== 'team2') {
      logger.info(`[ELO] Match ${matchId} is a draw; skipping ELO updates`);
      return [];
    }

    const rows = await loadEloStats(knex, matchId);
    if (!bothTeamsRanked(rows)) {
      logger.warn(
        `[ELO] Match ${matchId} has no registered players on one or both teams; skipping`,
      );
      return [];
    }

    const ids = rows.flatMap((r) => (r.userId != null ? [r.userId] : []));
    const users = await knex('users').whereIn('id', ids).select('id', 'elo_rating');
    const eloOf = new Map(
      users.map((u: { id: number; elo_rating: number }) => [
        Number(u.id),
        u.elo_rating ?? DEFAULT_ELO,
      ]),
    );
    const results = computeMatchElo(
      {
        winner: match.winner,
        team1Score: Number(match.team1_score ?? 0),
        team2Score: Number(match.team2_score ?? 0),
      },
      rows.map((r) => ({
        ...r,
        elo: r.userId != null ? (eloOf.get(r.userId) ?? DEFAULT_ELO) : DEFAULT_ELO,
      })),
      loadEnv().ELO_K,
    );

    await knex.transaction(async (trx) => {
      for (const r of results) {
        await trx('users').where('id', r.userId).update({ elo_rating: r.eloAfter });
        await trx('elo_history').insert(historyRow(matchId, r));
      }
    });

    const names = new Map(rows.map((r) => [r.userId, r.displayName]));
    logger.info(`[ELO] Match ${matchId} completed: ${results.length} players updated`);
    return results.map((r) => ({
      userId: String(r.userId),
      displayName: names.get(r.userId) ?? undefined,
      eloBefore: r.eloBefore,
      eloAfter: r.eloAfter,
      change: r.change,
      base: r.base,
      performance: r.performance,
      result: r.result,
    }));
  } catch (error) {
    logger.error(`[ELO] Failed to update ELO for match ${matchId}:`, error);
    throw error;
  }
}

function historyRow(matchId: number | string, r: EloResult) {
  return {
    user_id: r.userId,
    match_id: matchId,
    elo_before: r.eloBefore,
    elo_after: r.eloAfter,
    change: r.change,
    base_change: r.base,
    performance_change: r.performance,
    result: r.result,
  };
}

/**
 * Refaz o ELO de todo mundo do zero (1000), partida a partida em ordem de played_at, com a regra atual.
 * Reexecutável: atualiza a linha de elo_history de cada (jogador, partida) no lugar ou cria se faltar; não apaga
 * partidas, stats nem linhas de histórico. No fim, users.elo_rating = ELO depois da última partida de cada um.
 * Rodar sem partida ao vivo (um map_result no meio disputaria o mesmo jogador).
 */
export async function recalculateAllElo(
  knex: Knex,
  k: number = loadEnv().ELO_K,
): Promise<Array<{ userId: number; before: number; after: number }>> {
  const matches = await knex('matches')
    .whereNotNull('webhook_source')
    .whereIn('winner', ['team1', 'team2'])
    .select('id', 'winner', 'team1_score', 'team2_score')
    .orderBy('played_at', 'asc')
    .orderBy('id', 'asc');
  const elo = new Map<number, number>();
  return knex.transaction(async (trx) => {
    for (const m of matches) {
      const rows = await loadEloStats(trx, m.id);
      if (!bothTeamsRanked(rows)) continue;
      const results = computeMatchElo(
        {
          winner: m.winner,
          team1Score: Number(m.team1_score ?? 0),
          team2Score: Number(m.team2_score ?? 0),
        },
        rows.map((r) => ({
          ...r,
          elo: r.userId != null ? (elo.get(r.userId) ?? DEFAULT_ELO) : DEFAULT_ELO,
        })),
        k,
      );
      for (const r of results) {
        elo.set(r.userId, r.eloAfter);
        const row = historyRow(m.id, r);
        const where = { user_id: r.userId, match_id: m.id };
        if (await trx('elo_history').where(where).first('id')) {
          await trx('elo_history').where(where).update(row);
        } else {
          await trx('elo_history').insert(row);
        }
      }
    }
    const ids = [...elo.keys()];
    const before = ids.length
      ? await trx('users').whereIn('id', ids).select('id', 'elo_rating')
      : [];
    const prev = new Map(
      before.map((u: { id: number; elo_rating: number }) => [Number(u.id), u.elo_rating]),
    );
    for (const [id, after] of elo) await trx('users').where('id', id).update({ elo_rating: after });
    return ids.map((id) => ({
      userId: id,
      before: prev.get(id) ?? DEFAULT_ELO,
      after: elo.get(id)!,
    }));
  });
}

export default {
  computeMatchElo,
  getLevelFromElo,
  updatePlayerEloOnMatch,
  recalculateAllElo,
};

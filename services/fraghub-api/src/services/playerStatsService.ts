import type { Knex } from 'knex';

/**
 * Estatísticas derivadas de partida e de carreira. Tudo sai das linhas de `stats` + `matches` gravadas pelo webhook;
 * rodadas do mapa = team1_score + team2_score. Campo null = a partida não tem o dado (gravada antes da migração 016).
 */

export type Result = 'win' | 'loss' | 'draw';

export type PlayerMatchRow = {
  matchId: number;
  map: string;
  playedAt: Date | string | null;
  winner: 'team1' | 'team2' | 'draw' | null;
  team1Score: number;
  team2Score: number;
  team: 'team1' | 'team2' | null;
  kills: number;
  deaths: number;
  assists: number;
  headshots: number;
  mvps: number;
  damage: number | null;
  utilityDamage: number | null;
  enemiesFlashed: number | null;
  kills2k: number | null;
  kills3k: number | null;
  kills4k: number | null;
  kills5k: number | null;
  clutch1v1: number | null;
  clutch1v2: number | null;
  eloChange: number | null;
};

const r2 = (n: number) => Math.round(n * 100) / 100;
const r1 = (n: number) => Math.round(n * 10) / 10;

export function kdr(kills: number, deaths: number): number {
  return deaths > 0 ? r2(kills / deaths) : kills;
}

export function hsPercent(headshots: number, kills: number): number {
  return kills > 0 ? r1((headshots / kills) * 100) : 0;
}

/** ADR = dano / rodadas; null sem dado de dano. */
export function adr(damage: number | null, rounds: number): number | null {
  return damage == null || rounds <= 0 ? null : r1(damage / rounds);
}

export function matchResult(team: string | null, winner: string | null): Result {
  if (winner === 'draw' || !team || !winner) return 'draw';
  return team === winner ? 'win' : 'loss';
}

/**
 * Rating FragHub (não é o rating da HLTV): média ponderada de três razões contra a média de um jogador comum de CS2,
 * então 1.00 = jogador médio.
 *   com dano: 0.40·(KPR/0.68) + 0.20·(sobrevivência/0.32) + 0.40·(ADR/75)
 *   sem dano: 0.65·(KPR/0.68) + 0.35·(sobrevivência/0.32)      (partidas antigas)
 * KPR = kills por rodada; sobrevivência = 1 − mortes por rodada.
 */
export function fraghubRating(
  kills: number,
  deaths: number,
  rounds: number,
  damage: number | null,
): number | null {
  if (rounds <= 0) return null;
  const kpr = kills / rounds / 0.68;
  const surv = Math.max(0, 1 - deaths / rounds) / 0.32;
  if (damage == null) return r2(0.65 * kpr + 0.35 * surv);
  return r2(0.4 * kpr + 0.2 * surv + 0.4 * (damage / rounds / 75));
}

/** Uma linha de partida já com os números derivados, do ponto de vista do jogador. */
export function matchLine(row: PlayerMatchRow) {
  const rounds = row.team1Score + row.team2Score;
  const own = row.team === 'team2' ? row.team2Score : row.team1Score;
  const opp = row.team === 'team2' ? row.team1Score : row.team2Score;
  return {
    matchId: row.matchId,
    map: row.map,
    playedAt: row.playedAt,
    result: matchResult(row.team, row.winner),
    score: { own, opp },
    rounds,
    kills: row.kills,
    deaths: row.deaths,
    assists: row.assists,
    mvps: row.mvps,
    kdr: kdr(row.kills, row.deaths),
    hsPercent: hsPercent(row.headshots, row.kills),
    adr: adr(row.damage, rounds),
    rating: fraghubRating(row.kills, row.deaths, rounds, row.damage),
    eloChange: row.eloChange,
  };
}

/** Soma que fica null se nenhuma linha tem o campo (dado inexistente ≠ zero). */
function sumOrNull(rows: PlayerMatchRow[], key: keyof PlayerMatchRow): number | null {
  const vals = rows.map((r) => r[key]).filter((v): v is number => typeof v === 'number');
  return vals.length ? vals.reduce((a, b) => a + b, 0) : null;
}

/** Linhas da mais recente para a mais antiga. */
export function currentStreak(rows: PlayerMatchRow[]): { result: Result; count: number } | null {
  if (!rows.length) return null;
  const first = matchResult(rows[0].team, rows[0].winner);
  let count = 0;
  for (const r of rows) {
    if (matchResult(r.team, r.winner) !== first) break;
    count++;
  }
  return { result: first, count };
}

function totals(rows: PlayerMatchRow[]) {
  let wins = 0,
    losses = 0,
    draws = 0,
    kills = 0,
    deaths = 0,
    assists = 0,
    headshots = 0,
    mvps = 0,
    rounds = 0,
    damage = 0,
    damageRounds = 0;
  for (const r of rows) {
    const res = matchResult(r.team, r.winner);
    if (res === 'win') wins++;
    else if (res === 'loss') losses++;
    else draws++;
    kills += r.kills;
    deaths += r.deaths;
    assists += r.assists;
    headshots += r.headshots;
    mvps += r.mvps;
    const rr = r.team1Score + r.team2Score;
    rounds += rr;
    if (r.damage != null) {
      damage += r.damage;
      damageRounds += rr;
    }
  }
  const careerAdr = damageRounds > 0 ? r1(damage / damageRounds) : null;
  return {
    matchesPlayed: rows.length,
    wins,
    losses,
    draws,
    winRate: rows.length ? r1((wins / rows.length) * 100) : 0,
    kills,
    deaths,
    assists,
    headshots,
    mvps,
    rounds,
    kdr: kdr(kills, deaths),
    kpr: rounds > 0 ? r2(kills / rounds) : 0,
    hsPercent: hsPercent(headshots, kills),
    adr: careerAdr,
    // ADR da carreira vale pelas partidas com dano; KPR e sobrevivência por todas.
    rating:
      rounds > 0
        ? fraghubRating(kills, deaths, rounds, careerAdr == null ? null : careerAdr * rounds)
        : null,
  };
}

/** Desempenho por mapa, do mais jogado para o menos. */
export function byMap(rows: PlayerMatchRow[]) {
  const groups = new Map<string, PlayerMatchRow[]>();
  for (const r of rows) groups.set(r.map, [...(groups.get(r.map) ?? []), r]);
  return [...groups.entries()]
    .map(([map, rs]) => {
      const t = totals(rs);
      return {
        map,
        matches: t.matchesPlayed,
        wins: t.wins,
        winRate: t.winRate,
        kdr: t.kdr,
        adr: t.adr,
        rating: t.rating,
      };
    })
    .sort((a, b) => b.matches - a.matches || b.winRate - a.winRate || a.map.localeCompare(b.map));
}

/** Resumo da carreira. Linhas da mais recente para a mais antiga. */
export function summarize(rows: PlayerMatchRow[]) {
  return {
    ...totals(rows),
    streak: currentStreak(rows),
    form: rows.slice(0, 5).map((r) => matchResult(r.team, r.winner)),
    multiKills: {
      k2: sumOrNull(rows, 'kills2k'),
      k3: sumOrNull(rows, 'kills3k'),
      k4: sumOrNull(rows, 'kills4k'),
      k5: sumOrNull(rows, 'kills5k'),
    },
    clutches: { v1: sumOrNull(rows, 'clutch1v1'), v2: sumOrNull(rows, 'clutch1v2') },
    utilityDamage: sumOrNull(rows, 'utilityDamage'),
    enemiesFlashed: sumOrNull(rows, 'enemiesFlashed'),
    maps: byMap(rows),
  };
}

const num = (v: unknown) => Number(v ?? 0);
const numOrNull = (v: unknown) => (v == null ? null : Number(v));

/** Partidas de um jogador (por user_id ou Steam), da mais recente para a mais antiga, com a variação de ELO. */
export async function loadPlayerMatchRows(
  knex: Knex,
  user: { id: number; steam_id: string | null },
  page?: { limit: number; offset: number; game?: string },
): Promise<PlayerMatchRow[]> {
  let q = knex('stats as s')
    .innerJoin('matches as m', 'm.id', 's.match_id')
    .leftJoin('elo_history as eh', function () {
      this.on('eh.match_id', '=', 'm.id').andOn('eh.user_id', '=', knex.raw('?', [user.id]));
    })
    .where(function () {
      void this.where('s.user_id', user.id);
      if (user.steam_id) void this.orWhere('s.steam_id', user.steam_id);
    })
    .whereNotNull('m.webhook_source')
    .select(
      'm.id as matchId',
      'm.map',
      'm.played_at as playedAt',
      'm.winner',
      'm.team1_score as team1Score',
      'm.team2_score as team2Score',
      's.team',
      's.kills',
      's.deaths',
      's.assists',
      's.headshots',
      's.mvps',
      's.damage',
      's.utility_damage as utilityDamage',
      's.enemies_flashed as enemiesFlashed',
      's.kills_2k as kills2k',
      's.kills_3k as kills3k',
      's.kills_4k as kills4k',
      's.kills_5k as kills5k',
      's.clutch_1v1 as clutch1v1',
      's.clutch_1v2 as clutch1v2',
      'eh.change as eloChange',
    )
    .orderBy('m.played_at', 'desc')
    .orderBy('m.id', 'desc');
  // shortcut: o resumo carrega todas as partidas do jogador em memória; passar a agregar em SQL se alguém
  // chegar a milhares de partidas.
  if (page?.game) q = q.andWhere('m.game', page.game);
  if (page) q = q.offset(page.offset).limit(page.limit);
  const rows = (await q) as Record<string, unknown>[];
  const seen = new Set<number>();
  const out: PlayerMatchRow[] = [];
  for (const r of rows) {
    const matchId = num(r.matchId);
    if (seen.has(matchId)) continue; // mesma partida por user_id e por steam_id
    seen.add(matchId);
    out.push({
      matchId,
      map: String(r.map ?? ''),
      playedAt: (r.playedAt as Date | string | null) ?? null,
      winner: (r.winner as PlayerMatchRow['winner']) ?? null,
      team1Score: num(r.team1Score),
      team2Score: num(r.team2Score),
      team: (r.team as PlayerMatchRow['team']) ?? null,
      kills: num(r.kills),
      deaths: num(r.deaths),
      assists: num(r.assists),
      headshots: num(r.headshots),
      mvps: num(r.mvps),
      damage: numOrNull(r.damage),
      utilityDamage: numOrNull(r.utilityDamage),
      enemiesFlashed: numOrNull(r.enemiesFlashed),
      kills2k: numOrNull(r.kills2k),
      kills3k: numOrNull(r.kills3k),
      kills4k: numOrNull(r.kills4k),
      kills5k: numOrNull(r.kills5k),
      clutch1v1: numOrNull(r.clutch1v1),
      clutch1v2: numOrNull(r.clutch1v2),
      eloChange: numOrNull(r.eloChange),
    });
  }
  return out;
}

export type MatchPlayerRow = {
  steamId: string | null;
  userId: number | null;
  displayName: string | null;
  avatarUrl: string | null;
  team: 'team1' | 'team2' | null;
  kills: number;
  deaths: number;
  assists: number;
  headshots: number;
  mvps: number;
  score: number;
  damage: number | null;
  utilityDamage: number | null;
  enemiesFlashed: number | null;
  kills2k: number | null;
  kills3k: number | null;
  kills4k: number | null;
  kills5k: number | null;
  clutch1v1: number | null;
  clutch1v2: number | null;
  eloChange: number | null;
  eloAfter: number | null;
};

/** Linha do placar da partida com os números derivados. */
export function scoreboardLine(p: MatchPlayerRow, rounds: number) {
  return {
    steamId: p.steamId,
    userId: p.userId != null ? String(p.userId) : null,
    displayName: p.displayName,
    avatarUrl: p.avatarUrl,
    team: p.team,
    kills: p.kills,
    deaths: p.deaths,
    assists: p.assists,
    headshots: p.headshots,
    mvps: p.mvps,
    score: p.score,
    kdr: kdr(p.kills, p.deaths),
    plusMinus: p.kills - p.deaths,
    hsPercent: hsPercent(p.headshots, p.kills),
    adr: adr(p.damage, rounds),
    rating: fraghubRating(p.kills, p.deaths, rounds, p.damage),
    utilityDamage: p.utilityDamage,
    enemiesFlashed: p.enemiesFlashed,
    multiKills: { k2: p.kills2k, k3: p.kills3k, k4: p.kills4k, k5: p.kills5k },
    clutches: { v1: p.clutch1v1, v2: p.clutch1v2 },
    eloChange: p.eloChange,
    eloAfter: p.eloAfter,
  };
}

export async function loadMatchPlayers(knex: Knex, matchId: number): Promise<MatchPlayerRow[]> {
  const rows = (await knex('stats as s')
    .leftJoin('users as u', 'u.id', 's.user_id')
    .leftJoin('elo_history as eh', function () {
      this.on('eh.match_id', '=', 's.match_id').andOn('eh.user_id', '=', 's.user_id');
    })
    .where('s.match_id', matchId)
    .select(
      's.steam_id as steamId',
      's.user_id as userId',
      'u.display_name as displayName',
      'u.avatar_url as avatarUrl',
      's.team',
      's.kills',
      's.deaths',
      's.assists',
      's.headshots',
      's.mvps',
      's.score',
      's.damage',
      's.utility_damage as utilityDamage',
      's.enemies_flashed as enemiesFlashed',
      's.kills_2k as kills2k',
      's.kills_3k as kills3k',
      's.kills_4k as kills4k',
      's.kills_5k as kills5k',
      's.clutch_1v1 as clutch1v1',
      's.clutch_1v2 as clutch1v2',
      'eh.change as eloChange',
      'eh.elo_after as eloAfter',
    )) as Record<string, unknown>[];
  return rows.map((r) => ({
    steamId: (r.steamId as string | null) ?? null,
    userId: numOrNull(r.userId),
    displayName: (r.displayName as string | null) ?? null,
    avatarUrl: (r.avatarUrl as string | null) ?? null,
    team: (r.team as MatchPlayerRow['team']) ?? null,
    kills: num(r.kills),
    deaths: num(r.deaths),
    assists: num(r.assists),
    headshots: num(r.headshots),
    mvps: num(r.mvps),
    score: num(r.score),
    damage: numOrNull(r.damage),
    utilityDamage: numOrNull(r.utilityDamage),
    enemiesFlashed: numOrNull(r.enemiesFlashed),
    kills2k: numOrNull(r.kills2k),
    kills3k: numOrNull(r.kills3k),
    kills4k: numOrNull(r.kills4k),
    kills5k: numOrNull(r.kills5k),
    clutch1v1: numOrNull(r.clutch1v1),
    clutch1v2: numOrNull(r.clutch1v2),
    eloChange: numOrNull(r.eloChange),
    eloAfter: numOrNull(r.eloAfter),
  }));
}

/** round_history vem do MariaDB como texto (JSON = LONGTEXT) ou já como array. */
export function parseRoundHistory(raw: unknown): Array<'team1' | 'team2'> | null {
  let v = raw;
  if (typeof v === 'string') {
    try {
      v = JSON.parse(v);
    } catch {
      return null;
    }
  }
  return Array.isArray(v) && v.every((x) => x === 'team1' || x === 'team2') ? v : null;
}

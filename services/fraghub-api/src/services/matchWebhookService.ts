import type { Knex } from 'knex';
import type { NormalizedMatch } from './matchWebhookPayloads';
import { playerUserId } from './shadowUserService';

export async function persistWebhookMatch(
  trx: Knex,
  rawBody: unknown,
  n: NormalizedMatch,
): Promise<number> {
  const payloadJson = JSON.stringify(rawBody);
  const insertResult = await trx('matches').insert({
    game: n.game,
    map: n.map,
    status: 'finished',
    external_match_id: n.externalMatchId,
    team1_score: n.team1Score,
    team2_score: n.team2Score,
    winner: n.winner,
    duration_seconds: n.durationSeconds,
    server_ip: n.serverIp,
    webhook_source: n.source,
    raw_payload: payloadJson,
    played_at: n.playedAt,
    round_history: n.roundHistory ? JSON.stringify(n.roundHistory) : null,
  });
  const matchId = Number(Array.isArray(insertResult) ? insertResult[0] : insertResult);
  for (const p of n.players) {
    await trx('stats').insert({
      match_id: matchId,
      // Quem não tem conta vira jogador sombra: entra no ELO e no ranking.
      user_id: await playerUserId(trx, p.steamId64, p.displayName),
      steam_id: p.steamId64,
      team: p.team,
      kills: p.kills,
      deaths: p.deaths,
      assists: p.assists,
      headshots: p.headshots,
      mvps: p.mvps,
      score: p.score,
      ping_avg: p.pingAvg,
      damage: p.damage,
      utility_damage: p.utilityDamage,
      enemies_flashed: p.enemiesFlashed,
      kills_2k: p.kills2k,
      kills_3k: p.kills3k,
      kills_4k: p.kills4k,
      kills_5k: p.kills5k,
      clutch_1v1: p.clutch1v1,
      clutch_1v2: p.clutch1v2,
    });
  }
  return matchId;
}

import { timingSafeEqual } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { Router } from 'express';
import { z } from 'zod';
import { loadEnv } from '../config/env';
import { matchesWebhookLimiter } from '../middleware/rateLimits';
import { db } from '../db';
import { notifyMatchComplete } from '../services/discordNotifyService';
import { updateElo } from '../services/eloUpdateStub';
import { parseMatchWebhook, withLiveStats } from '../services/matchWebhookPayloads';
import { persistWebhookMatch } from '../services/matchWebhookService';
import { refreshShadowProfiles } from '../services/shadowUserService';
import { verifyAccessToken } from '../services/tokenService';
import { isDuplicateKeyError } from '../utils/dbErrors';
import * as eloService from '../services/eloService';
import { setLiveState, clearLiveState, getLiveState } from '../services/liveStateService';
import { power, powerEnabled } from '../services/gamePower';
import { moverParaTimes, voltarAoLobby } from '../services/voiceService';
import logger from '../logger';

const router = Router();

// Tracks recently finished matchIds to block late round_end events from re-setting live state.
// Capped at 20 entries; each entry expires after 10 minutes.
const finishedMatches = new Map<number, number>();
const FINISHED_TTL_MS = 10 * 60 * 1000;
function markMatchFinished(matchId: number): void {
  finishedMatches.set(matchId, Date.now());
  if (finishedMatches.size > 20) {
    const oldest = [...finishedMatches.entries()].sort((a, b) => a[1] - b[1])[0][0];
    finishedMatches.delete(oldest);
  }
}
function isMatchFinished(matchId: number): boolean {
  const ts = finishedMatches.get(matchId);
  if (!ts) return false;
  if (Date.now() - ts > FINISHED_TTL_MS) {
    finishedMatches.delete(matchId);
    return false;
  }
  return true;
}

// MatchZy não manda o nome do mapa nos eventos de partida: vem do estado da VM (A2S, pelo fraghub-power).
async function mapaAtual(): Promise<string | undefined> {
  if (!powerEnabled()) return undefined;
  try {
    return (await power('/status')).mapa ?? undefined;
  } catch {
    return undefined;
  }
}

// Eventos que a API usa; o resto do remote log do MatchZy (player_death, bomb_*, going_live...) é aceito e ignorado.
const HANDLED_EVENTS = new Set(['knife_start', 'round_end', 'map_result', 'series_end']);

function timingSafeStringEqual(a: string, b: string): boolean {
  if (a.length !== b.length) {
    return false;
  }
  return timingSafeEqual(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'));
}

function webhookSecretMiddleware(req: Request, res: Response, next: NextFunction): void {
  const env = loadEnv();
  const got = req.get('x-fraghub-secret');
  if (!got || !timingSafeStringEqual(got, env.WEBHOOK_SECRET)) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }
  next();
}

// Enviado pelo plugin fraghub-voice quando o MatchZy começa o round faca (knife_override.cfg).
const knifeStartSchema = z.object({
  event: z.literal('knife_start'),
  players: z
    .array(
      z.object({
        steamid: z.string().regex(/^\d{17}$/),
        name: z.string().max(128).optional(),
        side: z.enum(['ct', 't']),
      }),
    )
    .max(64),
});

const listMatchesQuery = z.object({
  page: z.coerce.number().int().positive(),
  limit: z.coerce
    .number()
    .int()
    .positive()
    .transform((n) => Math.min(50, n)),
  game: z.enum(['cs2', 'csgo']).optional(),
  map: z.string().max(64).optional(),
});

const listPlayerMatchesQuery = z.object({
  page: z.coerce.number().int().positive(),
  limit: z.coerce
    .number()
    .int()
    .positive()
    .transform((n) => Math.min(50, n)),
  game: z.enum(['cs2', 'csgo']).optional(),
});

function singleQueryParam(v: unknown): string | undefined {
  if (Array.isArray(v)) {
    return v[0];
  }
  if (v === undefined || v === null) {
    return undefined;
  }
  return String(v);
}

type AdminGate = 'ok' | 'no_auth' | 'not_admin';

async function adminFromBearer(req: Request): Promise<AdminGate> {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) {
    return 'no_auth';
  }
  const token = header.slice(7).trim();
  try {
    const env = loadEnv();
    const payload = verifyAccessToken(token, env.JWT_SECRET);
    const row = await db('users').where({ id: payload.sub }).first();
    if (!row || row.banned_at != null) {
      return 'no_auth';
    }
    if (row.role !== 'admin') {
      return 'not_admin';
    }
    return 'ok';
  } catch {
    return 'no_auth';
  }
}

router.post(
  '/matches/webhook',
  matchesWebhookLimiter,
  webhookSecretMiddleware,
  async (req: Request, res: Response, next: NextFunction) => {
    if (!HANDLED_EVENTS.has(req.body?.event)) {
      res.status(200).json({ ok: true, ignored: true });
      return;
    }
    logger.info('[WEBHOOK] Received CS2 match event', {
      event: req.body?.event,
      matchid: req.body?.matchid,
      ip: req.ip,
    });

    if (req.body?.event === 'knife_start') {
      const knife = knifeStartSchema.safeParse(req.body);
      if (!knife.success) {
        res.status(400).json({ error: 'Invalid knife_start payload' });
        return;
      }
      // Fire-and-forget: voz fora do ar não atrasa nem derruba a partida.
      void moverParaTimes(
        knife.data.players.map((p) => ({ steamId: p.steamid, name: p.name, side: p.side })),
        db,
      );
      res.status(200).json({ ok: true });
      return;
    }

    // Captura estado ao vivo a cada rodada
    if (req.body?.event === 'round_end') {
      const roundMatchId = Number((req.body as Record<string, unknown>).matchid);
      if (isMatchFinished(roundMatchId)) {
        res.status(200).json({ ok: true });
        return;
      }
      try {
        const b = req.body as Record<string, unknown>;
        const parseTeam = (t: Record<string, unknown>) => ({
          name: String(t.name ?? ''),
          score: Number(t.score ?? 0),
          players: ((t.players as Array<Record<string, unknown>>) ?? []).map((p) => {
            const s = (p.stats ?? {}) as Record<string, unknown>;
            return {
              steamId: String(p.steamid ?? ''),
              name: typeof p.name === 'string' ? p.name : null,
              kills: Number(s.kills ?? 0),
              deaths: Number(s.deaths ?? 0),
              assists: Number(s.assists ?? 0),
              headshots: Number(s.headshot_kills ?? 0),
              score: Number(s.score ?? 0),
              mvp: Number(s.mvp ?? 0),
            };
          }),
        });
        // MatchZy: winner = { side: "2"|"3", team: "team1"|"team2"|"none" }.
        const winnerTeam = (b.winner as Record<string, unknown> | undefined)?.team;
        const roundWinner: 'team1' | 'team2' | null =
          winnerTeam === 'team1' || winnerTeam === 'team2' ? winnerTeam : null;
        const mapNumber = Number(b.map_number ?? 0);
        const prev = getLiveState();
        const mapName =
          typeof b.map_name === 'string'
            ? b.map_name
            : prev?.matchId === roundMatchId && prev.mapNumber === mapNumber && prev.mapName
              ? prev.mapName
              : await mapaAtual();
        setLiveState(
          {
            matchId: roundMatchId,
            mapNumber,
            mapName,
            round: Number(b.round_number ?? 0),
            team1: parseTeam(b.team1 as Record<string, unknown>),
            team2: parseTeam(b.team2 as Record<string, unknown>),
            updatedAt: new Date().toISOString(),
          },
          roundWinner,
        );
      } catch {
        // non-blocking
      }
      res.status(200).json({ ok: true });
      return;
    }

    // series_end do MatchZy só traz o placar da série (as partidas já foram gravadas no map_result de cada mapa).
    if (req.body?.event === 'series_end' && !req.body.team1 && !req.body.team2) {
      clearLiveState();
      markMatchFinished(Number(req.body.matchid));
      void voltarAoLobby();
      res.status(200).json({ ok: true });
      return;
    }

    let body = req.body as Record<string, unknown>;
    // MatchZy manda map_result com players vazio: as estatísticas do mapa vêm no último round_end (estado ao vivo).
    if (body.event === 'map_result') {
      body = withLiveStats(body, getLiveState());
      if (!body.map_name) {
        const live = getLiveState();
        const mapName =
          live?.matchId === Number(body.matchid) && live.mapNumber === Number(body.map_number)
            ? live.mapName
            : await mapaAtual();
        if (mapName) body = { ...body, map_name: mapName };
      }
    }

    let normalized;
    try {
      normalized = parseMatchWebhook(body);
      logger.info('[WEBHOOK] Parsed match payload', {
        game: normalized.game,
        source: normalized.source,
        externalMatchId: normalized.externalMatchId,
        map: normalized.map,
        winner: normalized.winner,
        score: `${normalized.team1Score}-${normalized.team2Score}`,
        players: normalized.players.length,
      });
    } catch (e) {
      logger.warn('[WEBHOOK] Failed to parse payload', {
        error: e instanceof Error ? e.message : String(e),
        body: req.body,
      });
      res.status(400).json({ error: e instanceof Error ? e.message : 'Invalid payload' });
      return;
    }
    // Clear live state before persisting — match event arrived means match is over
    // regardless of whether DB persistence succeeds (avoids infinite live banner on DB errors).
    const incomingMatchId = Number((req.body as Record<string, unknown>).matchid);
    clearLiveState();
    markMatchFinished(incomingMatchId);
    // Só no fim da série: numa MD3 o time segue no canal entre um mapa e outro.
    if (req.body?.event === 'series_end') void voltarAoLobby();
    try {
      const matchId = await db.transaction(async (trx) =>
        persistWebhookMatch(trx, body, normalized),
      );
      logger.info('[WEBHOOK] Match persisted to DB', {
        matchId,
        statsInserted: normalized.players.length,
      });
      void refreshShadowProfiles(
        db,
        normalized.players.map((p) => p.steamId64),
      );
      try {
        updateElo(matchId);
      } catch (e) {
        logger.warn('[matches] updateElo stub failed', {
          error: e instanceof Error ? e.message : String(e),
        });
      }
      // Phase 5: Update ELO ratings from eloService
      let eloChanges: Awaited<ReturnType<typeof eloService.updatePlayerEloOnMatch>> = [];
      try {
        eloChanges = await eloService.updatePlayerEloOnMatch(String(matchId), body, db);
      } catch (e) {
        logger.warn('[matches] ELO update failed (non-blocking):', e);
      }
      const sortedByKills = [...normalized.players].sort((a, b) => b.kills - a.kills);
      const mvpPlayer = sortedByKills[0];
      const winnerTeam = normalized.winner === 'team1' ? 'TEAM_A' : 'TEAM_B';
      notifyMatchComplete({
        winner: winnerTeam as 'TEAM_A' | 'TEAM_B',
        score: { teamA: normalized.team1Score, teamB: normalized.team2Score },
        mvp: {
          id: mvpPlayer?.steamId64 ?? '',
          displayName: mvpPlayer?.displayName ?? mvpPlayer?.steamId64 ?? '—',
        },
        eloChanges: eloChanges.map((ec) => ({
          user: { id: ec.userId, displayName: ec.displayName ?? ec.userId },
          change: ec.change,
        })),
      });
      res.status(200).json({ matchId });
    } catch (e) {
      if (isDuplicateKeyError(e)) {
        res.status(409).json({ error: 'Duplicate match' });
        return;
      }
      next(e);
    }
  },
);

router.get('/matches', async (req: Request, res: Response, next: NextFunction) => {
  const parsed = listMatchesQuery.safeParse({
    page: singleQueryParam(req.query.page) ?? '1',
    limit: singleQueryParam(req.query.limit) ?? '20',
    game: singleQueryParam(req.query.game),
    map: singleQueryParam(req.query.map),
  });
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid query parameters', details: parsed.error.flatten() });
    return;
  }
  const { page, limit, game, map } = parsed.data;
  const offset = (page - 1) * limit;
  try {
    let countQ = db('matches as m').whereNotNull('m.webhook_source');
    let listQ = db('matches as m').whereNotNull('m.webhook_source');
    if (game) {
      countQ = countQ.andWhere('m.game', game);
      listQ = listQ.andWhere('m.game', game);
    }
    if (map) {
      countQ = countQ.andWhere('m.map', map);
      listQ = listQ.andWhere('m.map', map);
    }
    const countRow = await countQ.clone().clearSelect().select(db.raw('COUNT(*) AS c')).first();
    const total = Number((countRow as { c?: string | number } | undefined)?.c ?? 0);
    const rows = await listQ
      .clone()
      .select(
        'm.id',
        'm.game',
        'm.map',
        'm.team1_score as team1Score',
        'm.team2_score as team2Score',
        'm.winner',
        'm.duration_seconds as durationSeconds',
        'm.played_at as playedAt',
        db.raw('(SELECT COUNT(*) FROM stats s WHERE s.match_id = m.id) as playerCount'),
      )
      .orderBy('m.played_at', 'desc')
      .orderBy('m.id', 'desc')
      .offset(offset)
      .limit(limit);
    const totalPages = Math.max(1, Math.ceil(total / limit));
    res.status(200).json({
      data: rows.map((r: Record<string, unknown>) => ({
        id: r.id,
        game: r.game,
        map: r.map,
        team1Score: r.team1Score,
        team2Score: r.team2Score,
        winner: r.winner,
        durationSeconds: r.durationSeconds,
        playedAt: r.playedAt,
        playerCount: Number(r.playerCount ?? 0),
      })),
      meta: { total, page, limit, totalPages },
    });
  } catch (e) {
    next(e);
  }
});

router.get('/matches/:id', async (req: Request, res: Response, next: NextFunction) => {
  const id = Number.parseInt(req.params.id, 10);
  if (!Number.isFinite(id) || id < 1) {
    res.status(404).json({ error: 'Match not found' });
    return;
  }
  const includeRaw = String(req.query.includeRaw) === 'true';
  if (includeRaw) {
    const gate = await adminFromBearer(req);
    if (gate === 'no_auth') {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    if (gate === 'not_admin') {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }
  }
  try {
    const m = await db('matches').where({ id }).whereNotNull('webhook_source').first();
    if (!m) {
      res.status(404).json({ error: 'Match not found' });
      return;
    }
    const statsRows = await db('stats as s')
      .leftJoin('users as u', 'u.id', 's.user_id')
      .where('s.match_id', id)
      .select(
        's.steam_id as steamId',
        's.user_id as userId',
        'u.display_name as displayName',
        's.team',
        's.kills',
        's.deaths',
        's.assists',
        's.headshots',
        's.mvps',
        's.score',
      );
    const players = statsRows.map((r: Record<string, unknown>) => {
      const kills = Number(r.kills ?? 0);
      const deaths = Number(r.deaths ?? 0);
      const kdr = deaths > 0 ? Math.round((kills / deaths) * 100) / 100 : kills;
      return {
        steamId: r.steamId,
        userId: r.userId != null ? String(r.userId) : null,
        displayName: r.displayName ?? null,
        team: r.team,
        kills,
        deaths,
        assists: Number(r.assists ?? 0),
        headshots: Number(r.headshots ?? 0),
        mvps: Number(r.mvps ?? 0),
        score: Number(r.score ?? 0),
        kdr,
      };
    });
    const body: Record<string, unknown> = {
      id: m.id,
      game: m.game,
      map: m.map,
      team1Score: m.team1_score,
      team2Score: m.team2_score,
      winner: m.winner,
      durationSeconds: m.duration_seconds,
      playedAt: m.played_at,
      players,
    };
    if (includeRaw) {
      let raw = m.raw_payload;
      if (typeof raw === 'string') {
        try {
          raw = JSON.parse(raw) as unknown;
        } catch {
          raw = m.raw_payload;
        }
      }
      body.rawPayload = raw;
    }
    res.status(200).json(body);
  } catch (e) {
    next(e);
  }
});

router.get('/players/:id/matches', async (req: Request, res: Response, next: NextFunction) => {
  const id = Number.parseInt(req.params.id, 10);
  if (!Number.isFinite(id) || id < 1) {
    res.status(404).json({ error: 'Player not found' });
    return;
  }
  const parsed = listPlayerMatchesQuery.safeParse({
    page: singleQueryParam(req.query.page) ?? '1',
    limit: singleQueryParam(req.query.limit) ?? '20',
    game: singleQueryParam(req.query.game),
  });
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid query parameters', details: parsed.error.flatten() });
    return;
  }
  const { page, limit, game } = parsed.data;
  const offset = (page - 1) * limit;
  try {
    const user = await db('users').select('id', 'steam_id', 'banned_at').where({ id }).first();
    if (!user || user.banned_at != null) {
      res.status(404).json({ error: 'Player not found' });
      return;
    }
    let base = db('stats as s')
      .innerJoin('matches as m', 'm.id', 's.match_id')
      .where(function () {
        void this.where('s.user_id', id);
        if (user.steam_id) {
          void this.orWhere('s.steam_id', user.steam_id);
        }
      })
      .whereNotNull('m.webhook_source');
    if (game) {
      base = base.andWhere('m.game', game);
    }
    const countRow = await base
      .clone()
      .clearSelect()
      .select(db.raw('COUNT(DISTINCT m.id) AS c'))
      .first();
    const total = Number((countRow as { c?: string | number } | undefined)?.c ?? 0);
    const rows = await base
      .clone()
      .select(
        'm.id as matchId',
        'm.game',
        'm.map',
        'm.team1_score as team1Score',
        'm.team2_score as team2Score',
        'm.winner',
        'm.played_at as playedAt',
        's.kills',
        's.deaths',
        's.assists',
        's.team',
      )
      .orderBy('m.played_at', 'desc')
      .orderBy('m.id', 'desc')
      .offset(offset)
      .limit(limit);
    const totalPages = Math.max(1, Math.ceil(total / limit));
    res.status(200).json({
      data: rows.map((r: Record<string, unknown>) => ({
        matchId: r.matchId,
        game: r.game,
        map: r.map,
        team1Score: r.team1Score,
        team2Score: r.team2Score,
        winner: r.winner,
        playedAt: r.playedAt,
        yourStats: {
          team: r.team,
          kills: Number(r.kills ?? 0),
          deaths: Number(r.deaths ?? 0),
          assists: Number(r.assists ?? 0),
        },
      })),
      meta: { total, page, limit, totalPages },
    });
  } catch (e) {
    next(e);
  }
});

router.get('/players/:id/stats', async (req: Request, res: Response, next: NextFunction) => {
  const id = Number.parseInt(req.params.id, 10);
  if (!Number.isFinite(id) || id < 1) {
    res.status(404).json({ error: 'Player not found' });
    return;
  }
  try {
    const user = await db('users').select('id', 'steam_id', 'banned_at').where({ id }).first();
    if (!user || user.banned_at != null) {
      res.status(404).json({ error: 'Player not found' });
      return;
    }
    const rawAgg = await db.raw(
      `
      SELECT
        COUNT(DISTINCT s.match_id) AS matchesPlayed,
        COUNT(DISTINCT CASE WHEN m.winner = 'draw' THEN s.match_id END) AS draws,
        COUNT(DISTINCT CASE
          WHEN (m.winner = 'team1' AND s.team = 'team1') OR (m.winner = 'team2' AND s.team = 'team2')
          THEN s.match_id END) AS wins,
        COUNT(DISTINCT CASE
          WHEN (m.winner = 'team1' AND s.team = 'team2') OR (m.winner = 'team2' AND s.team = 'team1')
          THEN s.match_id END) AS losses,
        COALESCE(SUM(s.kills), 0) AS kills,
        COALESCE(SUM(s.deaths), 0) AS deaths,
        COALESCE(SUM(s.assists), 0) AS assists,
        COALESCE(SUM(s.headshots), 0) AS headshots,
        COALESCE(SUM(s.mvps), 0) AS mvps
      FROM stats s
      INNER JOIN matches m ON m.id = s.match_id
      WHERE m.webhook_source IS NOT NULL
        AND (s.user_id = ? OR (? IS NOT NULL AND s.steam_id = ?))
      `,
      [id, user.steam_id, user.steam_id],
    );
    const row = (rawAgg as [rows: Record<string, unknown>[], unknown])[0][0];
    const kills = Number(row?.kills ?? 0);
    const deaths = Number(row?.deaths ?? 0);
    const headshots = Number(row?.headshots ?? 0);
    const kdr = deaths > 0 ? Math.round((kills / deaths) * 100) / 100 : kills;
    const hsPercent = kills > 0 ? Math.round((headshots / kills) * 10000) / 100 : 0;
    const matchesPlayed = Number(row?.matchesPlayed ?? 0);
    const avgKills = matchesPlayed > 0 ? Math.round((kills / matchesPlayed) * 100) / 100 : 0;
    res.status(200).json({
      matchesPlayed,
      wins: Number(row?.wins ?? 0),
      losses: Number(row?.losses ?? 0),
      draws: Number(row?.draws ?? 0),
      kills,
      deaths,
      assists: Number(row?.assists ?? 0),
      headshots,
      mvps: Number(row?.mvps ?? 0),
      kdr,
      hsPercent,
      avgKillsPerMatch: avgKills,
    });
  } catch (e) {
    next(e);
  }
});

export default router;

import express from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// Rotas de leitura de estatística: perfil (/players/:id/stats e /matches), placar (/matches/:id) e ranking.
// O SQL de verdade fica em playerStatsService/userService (mockados aqui); a rota junta e calcula.
const ctx = vi.hoisted(() => ({
  first: {} as Record<string, unknown>,
  rows: [] as unknown[],
  players: [] as unknown[],
  list: [] as unknown[],
  total: 0,
}));

vi.mock('../db', () => {
  const chain = (table: string): unknown =>
    new Proxy(
      {},
      {
        get: (_t, prop) => {
          if (prop === 'first') return async () => ctx.first[table];
          if (prop === 'then') return undefined;
          return () => chain(table);
        },
      },
    );
  return { db: Object.assign((t: string) => chain(t.split(' ')[0]), { raw: () => 'raw' }) };
});

vi.mock('../services/playerStatsService', async (orig) => ({
  ...(await orig<typeof import('../services/playerStatsService')>()),
  loadPlayerMatchRows: vi.fn(async () => ctx.rows),
  loadMatchPlayers: vi.fn(async () => ctx.players),
}));

vi.mock('../services/userService', async (orig) => ({
  ...(await orig<typeof import('../services/userService')>()),
  countPublicUsers: vi.fn(async () => ctx.total),
  listPublicPlayersWithStats: vi.fn(async () => ctx.list),
}));

import matchesRouter from './matches';
import playersRouter from './players';

const app = express().use(express.json()).use('/api', matchesRouter).use('/api', playersRouter);

const statRow = (o: Record<string, unknown>) => ({
  matchId: 1,
  map: 'de_dust2',
  playedAt: '2026-12-14T22:00:00Z',
  winner: 'team1',
  team1Score: 13,
  team2Score: 9,
  team: 'team1',
  kills: 22,
  deaths: 11,
  assists: 4,
  headshots: 11,
  mvps: 4,
  damage: 2090,
  utilityDamage: null,
  enemiesFlashed: null,
  kills2k: 3,
  kills3k: 1,
  kills4k: 0,
  kills5k: 0,
  clutch1v1: 1,
  clutch1v2: 0,
  eloChange: 19,
  ...o,
});

beforeEach(() => {
  ctx.first = { users: { id: 7, steam_id: '76561198000000007', banned_at: null } };
  ctx.rows = [];
  ctx.players = [];
  ctx.list = [];
  ctx.total = 0;
});

describe('GET /players/:id/stats', () => {
  it('jogador sem partidas: zeros e null onde não há dado', async () => {
    const res = await request(app).get('/api/players/7/stats');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      matchesPlayed: 0,
      winRate: 0,
      adr: null,
      rating: null,
      streak: null,
      maps: [],
      multiKills: { k2: null, k5: null },
    });
  });

  it('resume a carreira: win rate pelo time do jogador, ADR, rating, sequência e mapas', async () => {
    ctx.rows = [
      statRow({ matchId: 2 }),
      statRow({ matchId: 1, team: 'team2', kills: 10, deaths: 16, damage: null }),
    ];
    const res = await request(app).get('/api/players/7/stats');
    expect(res.body).toMatchObject({
      matchesPlayed: 2,
      wins: 1,
      losses: 1,
      winRate: 50,
      kdr: 1.19,
      adr: 95,
      streak: { result: 'win', count: 1 },
      multiKills: { k2: 6, k3: 2 },
      clutches: { v1: 2 },
      maps: [{ map: 'de_dust2', matches: 2, winRate: 50 }],
    });
    expect(res.body.rating).toBeGreaterThan(0);
  });

  it('banido ou inexistente: 404', async () => {
    ctx.first = { users: { id: 7, banned_at: '2026-01-01' } };
    expect((await request(app).get('/api/players/7/stats')).status).toBe(404);
    expect((await request(app).get('/api/players/abc/stats')).status).toBe(404);
  });
});

describe('GET /players/:id/matches', () => {
  it('cada partida com resultado, placar do jogador, ADR, rating e variação de ELO', async () => {
    ctx.first.stats = { c: 1 };
    ctx.rows = [statRow({ team: 'team2' })];
    const res = await request(app).get('/api/players/7/matches?limit=5');
    expect(res.status).toBe(200);
    expect(res.body.meta).toEqual({ total: 1, page: 1, limit: 5, totalPages: 1 });
    expect(res.body.data[0]).toMatchObject({
      matchId: 1,
      result: 'loss',
      score: { own: 9, opp: 13 },
      adr: 95,
      eloChange: 19,
    });
  });
});

describe('GET /matches/:id', () => {
  it('placar com rodadas, sequência de rodadas e números por jogador', async () => {
    ctx.first.matches = {
      id: 1,
      game: 'cs2',
      map: 'de_dust2',
      team1_score: 13,
      team2_score: 9,
      winner: 'team1',
      duration_seconds: null,
      played_at: '2026-12-14T22:00:00Z',
      round_history: null,
    };
    ctx.players = [
      {
        ...statRow({}),
        steamId: '76561198000000007',
        userId: 7,
        displayName: 'Ana',
        avatarUrl: null,
        score: 55,
        eloAfter: 1019,
      },
    ];
    const res = await request(app).get('/api/matches/1');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ rounds: 22, roundHistory: null });
    expect(res.body.players[0]).toMatchObject({
      userId: '7',
      plusMinus: 11,
      adr: 95,
      hsPercent: 50,
      eloChange: 19,
    });
  });

  it('partida inexistente: 404', async () => {
    expect((await request(app).get('/api/matches/5')).status).toBe(404);
  });
});

describe('GET /players (ranking)', () => {
  it('nível, ELO, partidas e vitórias de verdade', async () => {
    ctx.total = 1;
    ctx.list = [
      {
        id: 7,
        display_name: 'Ana',
        avatar_url: null,
        steam_id: null,
        elo_rating: 1019,
        kills: 22,
        deaths: 11,
        assists: 4,
        matches_played: 1,
        wins: 1,
        losses: 0,
      },
    ];
    const res = await request(app).get('/api/players');
    expect(res.body.data[0]).toMatchObject({
      level: 5,
      eloRating: 1019,
      stats: { wins: 1, losses: 0, matchesPlayed: 1, kdr: 2 },
    });
    expect(res.body.meta.total).toBe(1);
  });
});

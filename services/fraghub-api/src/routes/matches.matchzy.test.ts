import express from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// Payloads no formato do MatchZy 0.9.3 (Events.cs / MatchData.cs): map_result sem jogadores, round_end com as
// estatísticas acumuladas e winner { side, team }, series_end só com o placar da série, sem nome de mapa.
const m = vi.hoisted(() => ({
  voltarAoLobby: vi.fn(async () => undefined),
  persist: vi.fn(async () => 99),
  power: vi.fn(async () => ({ mapa: 'de_mirage' })),
}));

vi.mock('../db', () => ({
  db: { transaction: (fn: (trx: unknown) => unknown) => fn({}) },
}));
vi.mock('../services/voiceService', () => ({
  moverParaTimes: vi.fn(async () => undefined),
  voltarAoLobby: m.voltarAoLobby,
}));
vi.mock('../services/matchWebhookService', () => ({ persistWebhookMatch: m.persist }));
vi.mock('../services/shadowUserService', () => ({
  refreshShadowProfiles: vi.fn(async () => undefined),
}));
vi.mock('../services/eloService', () => ({ updatePlayerEloOnMatch: vi.fn(async () => []) }));
vi.mock('../services/discordNotifyService', () => ({ notifyMatchComplete: vi.fn() }));
vi.mock('../services/gamePower', () => ({ powerEnabled: () => true, power: m.power }));

import matchesRouter from './matches';
import liveRouter from './live';
import { clearLiveState } from '../services/liveStateService';

const SECRET = process.env.WEBHOOK_SECRET!;
const app = express().use(express.json()).use('/api', matchesRouter).use('/api', liveRouter);
const post = (body: object) =>
  request(app).post('/api/matches/webhook').set('x-fraghub-secret', SECRET).send(body);

const player = (steamid: string, name: string, kills: number) => ({
  steamid,
  name,
  stats: { kills, deaths: 3, assists: 1, headshot_kills: 2, score: 20, mvp: 1, damage: 500 },
});
const team = (id: string, score: number, players: unknown[]) => ({
  id,
  name: `team_${id}`,
  series_score: 0,
  score,
  score_ct: 0,
  score_t: 0,
  players,
});
const roundEnd = (matchid: number, round: number, winner: string, t1: number, t2: number) => ({
  event: 'round_end',
  matchid,
  map_number: 0,
  round_number: round,
  round_time: 50000,
  reason: 8,
  winner: { side: '3', team: winner },
  team1: team('1', t1, [player('76561198000000001', 'Ana', 10)]),
  team2: team('2', t2, [player('76561198000000002', 'Bia', 7)]),
});

describe('webhook com payloads do MatchZy', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    clearLiveState();
  });

  it('eventos que a API não usa são aceitos sem processar', async () => {
    const res = await post({ event: 'player_death', matchid: 1, map_number: 0, round_number: 0 });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true, ignored: true });
    expect(m.persist).not.toHaveBeenCalled();
  });

  it('round_end alimenta /api/live com mapa, placar, vencedor da rodada e jogadores', async () => {
    expect((await post(roundEnd(7, 0, 'team1', 1, 0))).status).toBe(200);
    await post(roundEnd(7, 1, 'team2', 1, 1));
    const live = (await request(app).get('/api/live')).body;
    expect(live).toMatchObject({
      isLive: true,
      matchId: 7,
      mapName: 'de_mirage',
      round: 1,
      roundHistory: ['team1', 'team2'],
      team1: { score: 1, players: [{ steamId: '76561198000000001', kills: 10, headshots: 2 }] },
      team2: { score: 1 },
    });
    // Nome do mapa buscado uma vez por mapa, não a cada rodada.
    expect(m.power).toHaveBeenCalledTimes(1);
  });

  it('map_result sem jogadores grava com as estatísticas do último round_end e limpa o ao vivo', async () => {
    await post(roundEnd(8, 20, 'team1', 13, 8));
    const res = await post({
      event: 'map_result',
      matchid: 8,
      map_number: 0,
      winner: { side: '3', team: 'team1' },
      team1: team('1', 13, []),
      team2: team('2', 8, []),
    });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ matchId: 99 });
    const normalized = (m.persist.mock.calls[0] as unknown[])[2] as {
      map: string;
      externalMatchId: string;
      winner: string;
      players: Array<{ steamId64: string; team: string; kills: number; headshots: number }>;
    };
    expect(normalized).toMatchObject({ map: 'de_mirage', externalMatchId: '8-0', winner: 'team1' });
    expect(normalized.players).toEqual([
      expect.objectContaining({
        steamId64: '76561198000000001',
        team: 'team1',
        kills: 10,
        headshots: 2,
      }),
      expect.objectContaining({ steamId64: '76561198000000002', team: 'team2', kills: 7 }),
    ]);
    expect((await request(app).get('/api/live')).body).toEqual({ isLive: false });
    // round_end atrasado da partida encerrada não religa o ao vivo.
    await post(roundEnd(8, 20, 'team1', 13, 8));
    expect((await request(app).get('/api/live')).body).toEqual({ isLive: false });
  });

  it('map_result empatado (team "none") vira draw pelo placar', async () => {
    const res = await post({
      event: 'map_result',
      matchid: 9,
      map_number: 0,
      winner: { side: '0', team: 'none' },
      team1: team('1', 12, []),
      team2: team('2', 12, []),
    });
    expect(res.status).toBe(200);
    expect((m.persist.mock.calls[0] as unknown[])[2]).toMatchObject({
      winner: 'draw',
      players: [],
    });
  });

  it('series_end do MatchZy (só placar da série) devolve o time ao lobby sem gravar partida', async () => {
    await post(roundEnd(10, 3, 'team1', 2, 2));
    const res = await post({
      event: 'series_end',
      matchid: 10,
      time_until_restore: 10,
      winner: { side: '3', team: 'team1' },
      team1_series_score: 1,
      team2_series_score: 0,
    });
    expect(res.status).toBe(200);
    expect(m.voltarAoLobby).toHaveBeenCalledTimes(1);
    expect(m.persist).not.toHaveBeenCalled();
    expect((await request(app).get('/api/live')).body).toEqual({ isLive: false });
  });
});

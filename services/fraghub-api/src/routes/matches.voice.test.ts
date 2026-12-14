import express from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const voice = vi.hoisted(() => ({
  moverParaTimes: vi.fn(async () => undefined),
  voltarAoLobby: vi.fn(async () => undefined),
}));

vi.mock('../db', () => ({ db: vi.fn() }));
vi.mock('../services/voiceService', () => voice);

import matchesRouter from './matches';

const SECRET = process.env.WEBHOOK_SECRET!;
const app = express().use(express.json()).use('/api', matchesRouter);
const post = (body: object, secret = SECRET) =>
  request(app).post('/api/matches/webhook').set('x-fraghub-secret', secret).send(body);

describe('POST /api/matches/webhook knife_start', () => {
  beforeEach(() => vi.clearAllMocks());

  it('move os jogadores pelo lado no faca', async () => {
    const res = await post({
      event: 'knife_start',
      players: [
        { steamid: '76561198000000001', name: 'Fulano', side: 'ct' },
        { steamid: '76561198000000002', side: 't' },
      ],
    });
    expect(res.status).toBe(200);
    expect(voice.moverParaTimes).toHaveBeenCalledWith(
      [
        { steamId: '76561198000000001', name: 'Fulano', side: 'ct' },
        { steamId: '76561198000000002', name: undefined, side: 't' },
      ],
      expect.anything(),
    );
  });

  it('payload inválido é 400 e não mexe na voz', async () => {
    const res = await post({ event: 'knife_start', players: [{ steamid: 'x', side: 'spec' }] });
    expect(res.status).toBe(400);
    expect(voice.moverParaTimes).not.toHaveBeenCalled();
  });

  it('sem o segredo do plugin é 401', async () => {
    const res = await post({ event: 'knife_start', players: [] }, 'errado');
    expect(res.status).toBe(401);
    expect(voice.moverParaTimes).not.toHaveBeenCalled();
  });
});

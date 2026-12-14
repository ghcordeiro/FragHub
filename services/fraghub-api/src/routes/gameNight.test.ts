import express from 'express';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { signAccessToken } from '../services/tokenService';

type Row = Record<string, unknown>;

const ctx = vi.hoisted(() => ({
  users: [] as Row[],
  url: 'http://fraghub-power.test' as string | undefined,
}));

vi.mock('../db', () => ({
  db: (table: string) => ({
    where: (c: Row) => ({
      first: async () =>
        table === 'users'
          ? ctx.users.find((u) => Object.entries(c).every(([k, v]) => u[k] === v))
          : undefined,
    }),
  }),
}));

vi.mock('../config/env', async (orig) => {
  const real = await orig<typeof import('../config/env')>();
  return {
    loadEnv: () => ({
      ...real.loadEnv(),
      GAME_NIGHT_POWER_URL: ctx.url,
      GAME_NIGHT_POWER_TOKEN: 'segredo-do-lab',
    }),
  };
});

import gameNightRouter from './gameNight';

const app = express();
app.use(express.json());
app.use('/api/game-night', gameNightRouter);

const STATUS = {
  estado: 'online',
  jogadores: 4,
  maxJogadores: 12,
  mapa: 'de_mirage',
  ip: '1.2.3.4',
  porta: 27015,
  senha: 'abc123',
  ligadoPor: 'TS:Gui',
  ligadoEm: '2026-12-14T22:00:00.000Z',
  usoHojeMin: 40,
  tetoMin: 360,
};

function bearer(id: number, role: string) {
  const email = `u${id}@x.dev`;
  ctx.users.push({ id, email, role, display_name: `Jogador ${id}`, banned_at: null });
  return `Bearer ${signAccessToken({ sub: id, email, role, displayName: email }, process.env.JWT_SECRET!, { expiresInSeconds: 60 })}`;
}

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  ctx.users = [];
  ctx.url = 'http://fraghub-power.test';
  fetchMock = vi.fn(async () => new Response(JSON.stringify(STATUS), { status: 200 }));
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => vi.unstubAllGlobals());

describe('GET /api/game-night/status', () => {
  it('anônimo vê estado e connect sem senha', async () => {
    const res = await request(app).get('/api/game-night/status');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ estado: 'online', jogadores: 4, podeControlar: false });
    expect(res.body.connect).toBe('connect 1.2.3.4:27015');
    expect(JSON.stringify(res.body)).not.toContain('abc123');
    expect(res.body.ligadoPor).toBeNull();
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('http://fraghub-power.test/status');
    expect(init.headers.authorization).toBe('Bearer segredo-do-lab');
  });

  it('logado vê a senha; organizador pode controlar', async () => {
    const player = await request(app)
      .get('/api/game-night/status')
      .set('Authorization', bearer(1, 'player'));
    expect(player.body.connect).toBe('connect 1.2.3.4:27015; password abc123');
    expect(player.body.podeControlar).toBe(false);
    const org = await request(app)
      .get('/api/game-night/status')
      .set('Authorization', bearer(2, 'organizer'));
    expect(org.body.podeControlar).toBe(true);
  });

  it('sem config responde 503', async () => {
    ctx.url = undefined;
    const res = await request(app).get('/api/game-night/status');
    expect(res.status).toBe(503);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('serviço fora do ar vira 502', async () => {
    fetchMock.mockRejectedValueOnce(new Error('ECONNREFUSED'));
    const res = await request(app).get('/api/game-night/status');
    expect(res.status).toBe(502);
  });
});

describe('POST /api/game-night/ligar e /desligar', () => {
  it('jogador comum leva 403 e nada é chamado', async () => {
    const res = await request(app)
      .post('/api/game-night/ligar')
      .set('Authorization', bearer(1, 'player'));
    expect(res.status).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('sem login leva 401', async () => {
    const res = await request(app).post('/api/game-night/desligar');
    expect(res.status).toBe(401);
  });

  it('organizador liga, com o nome dele em "quem"', async () => {
    const res = await request(app)
      .post('/api/game-night/ligar')
      .set('Authorization', bearer(7, 'organizer'));
    expect(res.status).toBe(200);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('http://fraghub-power.test/ligar');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body)).toEqual({ quem: 'portal:Jogador 7' });
    expect(res.body.connect).toContain('password abc123');
  });

  it('admin desliga; teto do dia vira 429 com a mensagem do serviço', async () => {
    const auth = bearer(1, 'admin');
    expect(
      (await request(app).post('/api/game-night/desligar').set('Authorization', auth)).status,
    ).toBe(200);
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ erro: 'teto de 6 h' }), { status: 429 }),
    );
    const res = await request(app).post('/api/game-night/ligar').set('Authorization', auth);
    expect(res.status).toBe(429);
    expect(res.body.error).toBe('teto de 6 h');
  });
});

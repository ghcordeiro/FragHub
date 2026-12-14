import express from 'express';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { signAccessToken } from '../services/tokenService';

type Row = Record<string, unknown>;

const ctx = vi.hoisted(() => ({ users: [] as Row[] }));

// Knex de mentira: só where().first() e where().update().
vi.mock('../db', () => {
  const q = () => {
    const where = (c: Row) => {
      const m = () => ctx.users.filter((r) => Object.entries(c).every(([k, v]) => r[k] === v));
      return {
        first: async () => m()[0],
        update: async (patch: Row) => {
          m().forEach((r) => Object.assign(r, patch));
          return m().length;
        },
      };
    };
    return { where };
  };
  return { db: Object.assign(q, { fn: { now: () => 'now' } }) };
});

import playersRouter from './players';

const app = express();
app.use(express.json());
app.use('/api', playersRouter);

const tokenFor = (sub: number) =>
  `Bearer ${signAccessToken(
    { sub, email: `u${sub}@x.com`, role: 'player', displayName: 'Fulano' },
    process.env.JWT_SECRET!,
    { expiresInSeconds: 60 },
  )}`;
const sync = (sub: number) =>
  request(app).post('/api/players/me/steam-sync').set('Authorization', tokenFor(sub));

const AVATAR = 'https://avatars.akamai.steamstatic.com/abc_full.jpg';
const steamXml = (privacy: string) =>
  `<profile><steamID><![CDATA[Nome Steam]]></steamID><privacyState>${privacy}</privacyState><avatarFull><![CDATA[${AVATAR}]]></avatarFull></profile>`;
const mockFetch = (body: string | Error) =>
  vi
    .spyOn(globalThis, 'fetch')
    .mockImplementation(async () =>
      body instanceof Error ? Promise.reject(body) : new Response(body, { status: 200 }),
    );

beforeEach(() => {
  ctx.users = [1, 2, 3, 4].map((id) => ({
    id,
    email: `u${id}@x.com`,
    role: 'player',
    display_name: 'Fulano',
    avatar_url: null,
    elo_rating: 1000,
    steam_id: id === 1 ? null : `7656119809828163${id}`,
    banned_at: null,
  }));
});
afterEach(() => vi.restoreAllMocks());

describe('POST /players/me/steam-sync', () => {
  it('grava nome e foto do perfil Steam', async () => {
    const f = mockFetch(steamXml('public'));
    const res = await sync(2);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ displayName: 'Nome Steam', avatarUrl: AVATAR });
    expect(ctx.users[1]).toMatchObject({ display_name: 'Nome Steam', avatar_url: AVATAR });
    expect(String(f.mock.calls[0][0])).toBe(
      'https://steamcommunity.com/profiles/76561198098281632/?xml=1',
    );
  });

  it('sem Steam vinculada responde 409', async () => {
    expect((await sync(1)).status).toBe(409);
  });

  it('perfil privado ou Steam fora do ar não muda nada (502)', async () => {
    mockFetch(steamXml('private'));
    expect((await sync(3)).status).toBe(502);
    vi.restoreAllMocks();
    mockFetch(new Error('timeout'));
    expect((await sync(4)).status).toBe(502);
    expect(ctx.users[2]).toMatchObject({ display_name: 'Fulano', avatar_url: null });
    expect(ctx.users[3]).toMatchObject({ display_name: 'Fulano', avatar_url: null });
  });
});

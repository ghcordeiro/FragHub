/**
 * Integration-style tests for auth routes.
 * Uses vi.mock to stub the database and external services so no real DB connection is needed.
 */

import bcrypt from 'bcrypt';
import express from 'express';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// ---------------------------------------------------------------------------
// Hoisted mutable context for mocks
// ---------------------------------------------------------------------------

const ctx = vi.hoisted(() => ({
  // users table
  users: [] as Array<{
    id: number;
    email: string;
    password_hash: string;
    display_name: string;
    role: string;
    google_id: string | null;
    steam_id: string | null;
  }>,
  nextId: 1,
  // refresh_tokens table (keyed by token_hash)
  tokens: {} as Record<
    string,
    {
      id: number;
      user_id: number;
      token_hash: string;
      device_id: string | null;
      revoked_at: Date | null;
      expires_at: Date;
    }
  >,
  nextTokenId: 1,
}));

// ---------------------------------------------------------------------------
// Mock the db module
// ---------------------------------------------------------------------------

vi.mock('../db', () => {
  const buildKnexChain = (items: unknown[]) => ({
    where: vi.fn().mockReturnThis(),
    whereNull: vi.fn().mockReturnThis(),
    first: vi.fn(async () => items[0]),
    insert: vi.fn(async (row: Record<string, unknown>) => {
      (row as Record<string, unknown>).id = ctx.nextId++;
      (items as unknown[]).push(row);
      return [row.id];
    }),
    update: vi.fn(async () => 1),
  });

  const dbFn = vi.fn((table: string) => {
    if (table === 'users') {
      return {
        where: (criteria: Record<string, unknown>) => ({
          first: vi.fn(async () =>
            ctx.users.find((u) =>
              Object.entries(criteria).every(([k, v]) => (u as Record<string, unknown>)[k] === v),
            ),
          ),
          update: vi.fn(async (patch: Record<string, unknown>) => {
            ctx.users
              .filter((u) =>
                Object.entries(criteria).every(([k, v]) => (u as Record<string, unknown>)[k] === v),
              )
              .forEach((u) => Object.assign(u, patch));
            return 1;
          }),
        }),
        insert: vi.fn(async (row: Record<string, unknown>) => {
          const newUser = { ...row, id: ctx.nextId++ };
          ctx.users.push(newUser as (typeof ctx.users)[0]);
          return [newUser.id];
        }),
      };
    }
    if (table === 'refresh_tokens') {
      return {
        where: (criteria: Record<string, unknown>) => ({
          whereNull: (_col: string) => ({
            update: vi.fn(async () => 1),
          }),
          first: vi.fn(async () => {
            const hash = criteria.token_hash as string;
            return ctx.tokens[hash];
          }),
          update: vi.fn(async () => 1),
        }),
        insert: vi.fn(async (row: Record<string, unknown>) => {
          const id = ctx.nextTokenId++;
          ctx.tokens[row.token_hash as string] = {
            id,
            user_id: row.user_id as number,
            token_hash: row.token_hash as string,
            device_id: (row.device_id as string | null) ?? null,
            revoked_at: null,
            expires_at: row.expires_at as Date,
          };
          return [id];
        }),
      };
    }
    return buildKnexChain([]);
  });

  const _trxStub = {
    ...dbFn,
    users: ctx.users,
  };

  const transactionFn = vi.fn(async (cb: (trx: unknown) => Promise<unknown>) => {
    return cb(dbFn);
  });

  const mockDb = Object.assign(dbFn, {
    transaction: transactionFn,
    raw: vi.fn(),
  });

  return {
    db: mockDb,
    assertDatabaseConnection: vi.fn(),
  };
});

// OpenID da Steam mockado: a validação de verdade tem teste próprio em steamOpenIdService.test.ts.
const steamVerify = vi.hoisted(() => ({ result: { ok: true } as { ok: boolean; kind?: string } }));
vi.mock('../services/steamOpenIdService', async (orig) => {
  const real = await orig<typeof import('../services/steamOpenIdService')>();
  return { ...real, verifySteamOpenIdAssertion: vi.fn(async () => steamVerify.result) };
});
// Perfil Steam sem rede: o parser tem teste próprio em steamProfileService.test.ts.
vi.mock('../services/steamProfileService', async (orig) => {
  const real = await orig<typeof import('../services/steamProfileService')>();
  return { ...real, fetchSteamProfile: vi.fn(async () => ({})) };
});

// ---------------------------------------------------------------------------
// Import auth router AFTER mocks are set up
// ---------------------------------------------------------------------------

import authRouter from './auth';
import { verifySteamOpenIdAssertion } from '../services/steamOpenIdService';

const app = express();
app.use(express.json());
app.use(cookieParser());
app.use('/auth', authRouter);

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const BCRYPT_COST = 4; // low cost for tests

async function createUser(email: string, password: string, role = 'player') {
  const hash = await bcrypt.hash(password, BCRYPT_COST);
  const user = {
    id: ctx.nextId++,
    email,
    password_hash: hash,
    display_name: email.split('@')[0],
    role,
    google_id: null,
    steam_id: null,
  };
  ctx.users.push(user);
  return user;
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

beforeEach(() => {
  ctx.users = [];
  ctx.tokens = {};
  ctx.nextId = 1;
  ctx.nextTokenId = 1;
});

afterEach(() => {
  vi.clearAllMocks();
});

describe('POST /auth/register', () => {
  it('returns 400 for invalid email', async () => {
    const res = await request(app)
      .post('/auth/register')
      .send({ email: 'bad', password: 'Password1' });
    expect(res.status).toBe(400);
    expect(res.body).toHaveProperty('error');
  });

  it('returns 400 for weak password', async () => {
    const res = await request(app)
      .post('/auth/register')
      .send({ email: 'a@b.com', password: 'short' });
    expect(res.status).toBe(400);
  });

  it('returns 201 with accessToken for valid registration', async () => {
    const res = await request(app)
      .post('/auth/register')
      .send({ email: 'new@example.com', password: 'Password1', displayName: 'Alice' });

    expect(res.status).toBe(201);
    expect(res.body).toHaveProperty('accessToken');
    expect(res.body).toHaveProperty('user');
    expect(res.body.user.email).toBe('new@example.com');
    expect(res.body.user).not.toHaveProperty('password_hash');
  });

  it('sets refresh_token httpOnly cookie on registration', async () => {
    const res = await request(app)
      .post('/auth/register')
      .send({ email: 'cookie@test.com', password: 'Password1' });

    expect(res.status).toBe(201);
    const cookies = res.get('Set-Cookie');
    expect(Array.isArray(cookies)).toBe(true);
    const rtCookie = (cookies as string[]).find((c: string) => c.startsWith('refresh_token='));
    expect(rtCookie).toBeDefined();
    expect(rtCookie).toContain('HttpOnly');
  });
});

describe('POST /auth/login', () => {
  it('returns 401 for unknown email', async () => {
    const res = await request(app)
      .post('/auth/login')
      .send({ email: 'nobody@example.com', password: 'Password1' });
    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: 'Invalid credentials' });
  });

  it('returns 401 for wrong password', async () => {
    await createUser('alice@example.com', 'CorrectPass1');
    const res = await request(app)
      .post('/auth/login')
      .send({ email: 'alice@example.com', password: 'WrongPass1' });
    expect(res.status).toBe(401);
  });

  it('returns 400 for missing fields', async () => {
    const res = await request(app).post('/auth/login').send({ email: 'x@y.com' });
    expect(res.status).toBe(400);
  });

  it('returns 200 with accessToken for valid credentials', async () => {
    await createUser('bob@example.com', 'ValidPass1');
    const res = await request(app)
      .post('/auth/login')
      .send({ email: 'bob@example.com', password: 'ValidPass1' });

    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('accessToken');
    expect(res.body.user.email).toBe('bob@example.com');
    // Formato que o portal usa (User.name / User.steamId).
    expect(res.body.user.name).toBe('bob');
    expect(res.body.user.steamId).toBeNull();
  });

  it('sets refresh_token cookie on login', async () => {
    await createUser('carol@example.com', 'ValidPass1');
    const res = await request(app)
      .post('/auth/login')
      .send({ email: 'carol@example.com', password: 'ValidPass1' });

    expect(res.status).toBe(200);
    const cookies = res.get('Set-Cookie');
    expect(Array.isArray(cookies)).toBe(true);
    const rtCookie = (cookies as string[]).find((c: string) => c.startsWith('refresh_token='));
    expect(rtCookie).toBeDefined();
  });
});

describe('POST /auth/logout', () => {
  it('returns 204 with no body', async () => {
    const res = await request(app).post('/auth/logout');
    expect(res.status).toBe(204);
  });

  it('clears refresh_token cookie on logout (no cookie sent)', async () => {
    // Without a refresh_token cookie, logout should still return 204
    // (no DB call attempted when cookie is absent)
    const res = await request(app).post('/auth/logout');
    expect(res.status).toBe(204);
  });
});

describe('POST /auth/refresh', () => {
  it('returns 401 without refresh_token cookie', async () => {
    const res = await request(app).post('/auth/refresh');
    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: 'Unauthorized' });
  });

  it('returns 401 for invalid token string', async () => {
    const res = await request(app)
      .post('/auth/refresh')
      .set('Cookie', 'refresh_token=not-a-valid-jwt');
    expect(res.status).toBe(401);
  });
});

describe('POST /auth/refresh: margem de reuso', () => {
  async function loginCookie(): Promise<string> {
    await createUser('dave@example.com', 'ValidPass1');
    const res = await request(app)
      .post('/auth/login')
      .send({ email: 'dave@example.com', password: 'ValidPass1' });
    const rt = (res.get('Set-Cookie') as string[]).find((c) => c.startsWith('refresh_token='))!;
    return rt.split(';')[0];
  }

  // Um login só: o rate limit de login barra um segundo no mesmo arquivo.
  it('aceita token rotacionado há até 10 s e recusa depois disso', async () => {
    const cookie = await loginCookie();
    const row = Object.values(ctx.tokens)[0];

    row.revoked_at = new Date(Date.now() - 60_000);
    expect((await request(app).post('/auth/refresh').set('Cookie', cookie)).status).toBe(401);

    row.revoked_at = new Date(Date.now() - 3_000);
    const res = await request(app).post('/auth/refresh').set('Cookie', cookie);
    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('accessToken');
  });
});

describe('Steam login (OpenID 2.0)', () => {
  const STEAM_ID = '76561197960265728';
  const LOGIN_CALLBACK = 'http://127.0.0.1:3001/api/auth/steam/login/callback';

  function callbackQuery(state: string) {
    const claimed = `https://steamcommunity.com/openid/id/${STEAM_ID}`;
    return {
      state,
      'openid.mode': 'id_res',
      'openid.claimed_id': claimed,
      'openid.identity': claimed,
      'openid.return_to': `${LOGIN_CALLBACK}?state=${state}`,
    };
  }

  it('GET /steam/login uses only env URLs (ignores frontend query, Host and Origin)', async () => {
    const res = await request(app)
      .get('/auth/steam/login?frontend=https://evil.example')
      .set('Host', 'evil.example')
      .set('Origin', 'https://evil.example');
    expect(res.status).toBe(302);
    const loc = new URL(res.headers.location as string);
    expect(loc.origin + loc.pathname).toBe('https://steamcommunity.com/openid/login');
    expect(loc.searchParams.get('openid.realm')).toBe('http://127.0.0.1:3001');
    const returnTo = new URL(loc.searchParams.get('openid.return_to')!);
    expect(returnTo.origin + returnTo.pathname).toBe(LOGIN_CALLBACK);
    expect(res.headers.location).not.toContain('evil');
    const cookies = res.headers['set-cookie'] as unknown as string[];
    expect(cookies.some((c) => c.startsWith('steam_oauth_state=') && c.includes('HttpOnly'))).toBe(
      true,
    );
  });

  it('callback rejects a state that does not match the cookie', async () => {
    const res = await request(app)
      .get('/auth/steam/login/callback')
      .query(callbackQuery('aaa'))
      .set('Cookie', 'steam_oauth_state=bbb');
    expect(res.status).toBe(302);
    expect(res.headers.location).toBe('http://127.0.0.1:5173/login?error=steam_oauth_state');
    expect(verifySteamOpenIdAssertion).not.toHaveBeenCalled();
  });

  it('callback with a valid assertion creates the user and redirects to FRONTEND_URL', async () => {
    steamVerify.result = { ok: true };
    const res = await request(app)
      .get('/auth/steam/login/callback')
      .query({ ...callbackQuery('s1'), frontend: 'https://evil.example' })
      .set('Cookie', 'steam_oauth_state=s1');
    expect(res.status).toBe(302);
    expect(res.headers.location).toMatch(/^http:\/\/127\.0\.0\.1:5173\/auth\/callback\?token=/);
    expect(vi.mocked(verifySteamOpenIdAssertion).mock.calls[0]![1]).toBe(LOGIN_CALLBACK);
    expect(ctx.users.find((u) => u.steam_id === STEAM_ID)).toBeDefined();
  });

  it('callback de quem jogou sem conta (sombra) entra na mesma conta e ela deixa de ser sombra', async () => {
    steamVerify.result = { ok: true };
    ctx.users.push({
      id: 77,
      email: `steam_${STEAM_ID}@steam.local`,
      display_name: 'Fulano',
      role: 'player',
      steam_id: STEAM_ID,
      shadow: 1,
    } as unknown as (typeof ctx.users)[0]);
    const res = await request(app)
      .get('/auth/steam/login/callback')
      .query(callbackQuery('s9'))
      .set('Cookie', 'steam_oauth_state=s9');
    expect(res.headers.location).toMatch(/\/auth\/callback\?token=/);
    expect(ctx.users).toHaveLength(1);
    expect((ctx.users[0] as unknown as { shadow: number }).shadow).toBe(0);
  });

  it('callback with an assertion Steam rejects creates nothing', async () => {
    steamVerify.result = { ok: false, kind: 'invalid' };
    const res = await request(app)
      .get('/auth/steam/login/callback')
      .query(callbackQuery('s2'))
      .set('Cookie', 'steam_oauth_state=s2');
    expect(res.headers.location).toBe('http://127.0.0.1:5173/login?error=steam_invalid');
    expect(ctx.users).toHaveLength(0);
  });
});

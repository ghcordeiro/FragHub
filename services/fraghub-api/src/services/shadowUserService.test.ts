import express from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

type Row = Record<string, unknown>;

// Banco em memória: só o que o webhook, o vínculo Steam e o sombra usam (where/first/update/insert).
const ctx = vi.hoisted(() => ({ t: {} as Record<string, Row[]>, nextId: 100 }));

vi.mock('../db', () => {
  const q = (table: string) => {
    const rows = (ctx.t[table] ??= []);
    const where = (c: Row) => {
      const m = () => rows.filter((r) => Object.entries(c).every(([k, v]) => r[k] === v));
      return {
        first: async () => m()[0],
        update: async (patch: Row) => {
          const hit = m();
          hit.forEach((r) => Object.assign(r, patch));
          return hit.length;
        },
      };
    };
    return {
      where,
      insert: async (row: Row) => {
        const id = ctx.nextId++;
        rows.push({ id, elo_rating: 1000, shadow: 0, banned_at: null, avatar_url: null, ...row });
        return [id];
      },
    };
  };
  const db = Object.assign(q, {
    fn: { now: () => 'agora' },
    transaction: async (fn: (trx: unknown) => unknown) => fn(db),
  });
  return { db };
});
vi.mock('../services/steamOpenIdService', async (orig) => ({
  ...(await orig<typeof import('./steamOpenIdService')>()),
  verifySteamOpenIdAssertion: vi.fn(async () => ({ ok: true })),
}));
const steam = vi.hoisted(() => ({
  fetchSteamProfile: vi.fn(async () => ({}) as { name?: string; avatarUrl?: string }),
}));
vi.mock('../services/steamProfileService', async (orig) => ({
  ...(await orig<typeof import('./steamProfileService')>()),
  fetchSteamProfile: steam.fetchSteamProfile,
}));

import { db } from '../db';
import steamRouter from '../routes/steam';
import { signSteamLinkState } from './steamState';
import { playerUserId, refreshShadowProfiles } from './shadowUserService';

const SID = '76561198000000042';
const users = () => ctx.t.users!;
const trx = db as unknown as Parameters<typeof playerUserId>[0];

beforeEach(() => {
  ctx.nextId = 100;
  ctx.t = {
    users: [
      {
        id: 1,
        email: 'ana@x.com',
        display_name: 'Ana',
        steam_id: null,
        shadow: 0,
        elo_rating: 1000,
        banned_at: null,
        role: 'player',
      },
      {
        id: 2,
        email: 'ban@x.com',
        display_name: 'Ban',
        steam_id: '76561198000000099',
        shadow: 0,
        elo_rating: 1000,
        banned_at: '2026-01-01',
        role: 'player',
      },
    ],
    stats: [],
    elo_history: [],
    queue_players: [],
    player_bans: [],
  };
  vi.clearAllMocks();
});

describe('playerUserId (webhook)', () => {
  it('cria um sombra para quem não tem conta, com email steam.local e nome do jogo', async () => {
    const id = await playerUserId(trx, SID, ' Fulano\u0007 ');
    const u = users().find((r) => r.id === id)!;
    expect(u).toMatchObject({
      steam_id: SID,
      email: `steam_${SID}@steam.local`,
      display_name: 'Fulano',
      role: 'player',
      shadow: 1,
      elo_rating: 1000,
    });
    expect(String(u.password_hash)).toMatch(/^\$2[aby]\$/);
    // Mesmo steamid de novo: mesma conta, nada novo.
    expect(await playerUserId(trx, SID, 'Outro')).toBe(id);
    expect(users()).toHaveLength(3);
  });

  it('sem nome no evento usa "Steam <fim do id>"; banido fica sem user_id e não ganha sombra', async () => {
    const id = await playerUserId(trx, SID, null);
    expect(users().find((r) => r.id === id)!.display_name).toBe('Steam 000042');
    expect(await playerUserId(trx, '76561198000000099', 'Ban')).toBeNull();
    expect(users()).toHaveLength(3);
  });

  it('refreshShadowProfiles grava nome e foto da Steam só no sombra sem foto; Steam fora não quebra', async () => {
    const id = await playerUserId(trx, SID, 'Fulano');
    steam.fetchSteamProfile.mockResolvedValueOnce({
      name: 'Nome Steam',
      avatarUrl: 'https://avatars.steamstatic.com/a.jpg',
    });
    await refreshShadowProfiles(trx, [SID, '76561198000000099']);
    expect(users().find((r) => r.id === id)).toMatchObject({
      display_name: 'Nome Steam',
      avatar_url: 'https://avatars.steamstatic.com/a.jpg',
    });
    expect(steam.fetchSteamProfile).toHaveBeenCalledTimes(1); // o banido não é sombra
    steam.fetchSteamProfile.mockRejectedValueOnce(new Error('429'));
    users().find((r) => r.id === id)!.avatar_url = null;
    await expect(refreshShadowProfiles(trx, [SID])).resolves.toBeUndefined();
  });
});

describe('vincular Steam que pertence a um sombra', () => {
  const app = express().use('/api/auth', steamRouter);
  const link = (userId: number) => {
    const state = signSteamLinkState(
      { userId, nonce: 'n', exp: Date.now() + 60000 },
      process.env.STEAM_STATE_SECRET!,
    );
    const claimed = `https://steamcommunity.com/openid/id/${SID}`;
    return request(app).get('/api/auth/steam/callback').query({
      state,
      'openid.mode': 'id_res',
      'openid.claimed_id': claimed,
      'openid.identity': claimed,
    });
  };

  it('absorve o sombra: stats, ELO, fila e bans vão para a conta; sombra fica sem steam_id, sem apagar', async () => {
    const shadowId = (await playerUserId(trx, SID, 'Fulano'))!;
    users().find((r) => r.id === shadowId)!.elo_rating = 1080;
    ctx.t.stats!.push({ id: 1, user_id: shadowId, match_id: 7 });
    ctx.t.elo_history!.push({ id: 1, user_id: shadowId, match_id: 7 });
    ctx.t.player_bans!.push({ id: 1, player_id: shadowId });

    const res = await link(1);
    expect(res.headers.location).toBe('http://127.0.0.1:5173/players/me?steam_linked=1');
    expect(users().find((r) => r.id === 1)).toMatchObject({ steam_id: SID, elo_rating: 1080 });
    expect(ctx.t.stats![0]!.user_id).toBe(1);
    expect(ctx.t.elo_history![0]!.user_id).toBe(1);
    expect(ctx.t.player_bans![0]!.player_id).toBe(1);
    expect(users().find((r) => r.id === shadowId)).toMatchObject({
      steam_id: null,
      email: `steam_${SID}+mesclado${shadowId}@steam.local`,
      banned_reason: 'Conta sombra mesclada na conta #1',
    });
    expect(users()).toHaveLength(3);
  });

  it('Steam de quem já entrou no portal (não sombra) continua steam_taken', async () => {
    const id = (await playerUserId(trx, SID, 'Fulano'))!;
    users().find((r) => r.id === id)!.shadow = 0; // já logou pela Steam
    const res = await link(1);
    expect(res.headers.location).toBe('http://127.0.0.1:5173/players/me?steam_error=steam_taken');
    expect(users().find((r) => r.id === 1)!.steam_id).toBeNull();
    expect(users().find((r) => r.id === id)!.steam_id).toBe(SID);
  });

  it('sombra banido passa o ban para a conta que vincula', async () => {
    const id = (await playerUserId(trx, SID, 'Fulano'))!;
    Object.assign(
      users().find((r) => r.id === id)!,
      {
        banned_at: '2026-02-02',
        banned_reason: 'wh',
      },
    );
    await link(1);
    expect(users().find((r) => r.id === 1)).toMatchObject({
      steam_id: SID,
      banned_at: '2026-02-02',
      banned_reason: 'wh',
    });
  });
});

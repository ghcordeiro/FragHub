import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import express from 'express';
import request from 'supertest';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { signAccessToken } from '../services/tokenService';

type Row = Record<string, unknown>;

const ctx = vi.hoisted(() => ({
  skinsOn: true,
  catalogDir: '',
  main: {} as Record<string, Row[]>,
  skins: {} as Record<string, Row[]>,
}));

// Knex de mentira, só o que as rotas e o skinsService usam: where/first/update/delete/insert/select.
function fakeKnex(tables: () => Record<string, Row[]>) {
  const q = (table: string) => {
    const all = () => (tables()[table] ??= []);
    const match = (c: Row) => all().filter((r) => Object.entries(c).every(([k, v]) => r[k] === v));
    const where = (c: Row) => ({
      first: async () => match(c)[0],
      update: async (patch: Row) => {
        const m = match(c);
        m.forEach((r) => Object.assign(r, patch));
        return m.length;
      },
      delete: async () => {
        const m = match(c);
        tables()[table] = all().filter((r) => !m.includes(r));
        return m.length;
      },
      then: (ok: (v: Row[]) => unknown, ko?: (e: unknown) => unknown) =>
        Promise.resolve(match(c)).then(ok, ko),
    });
    return {
      where,
      select: () => ({ where }),
      insert: async (r: Row) => {
        all().push({ ...r });
        return [all().length];
      },
    };
  };
  return Object.assign(q, { transaction: async (cb: (t: typeof q) => unknown) => cb(q) });
}

vi.mock('../db', () => ({
  db: fakeKnex(() => ctx.main),
  skinsDb: fakeKnex(() => ctx.skins),
}));

vi.mock('../config/env', async (orig) => {
  const real = await orig<typeof import('../config/env')>();
  return {
    loadEnv: () => ({
      ...real.loadEnv(),
      FRAGHUB_ENABLE_SKINS: ctx.skinsOn,
      SKINS_CATALOG_PATH: ctx.catalogDir,
    }),
  };
});

import skinsRouter from './skins';

const app = express();
app.use(express.json());
app.use('/api/skins', skinsRouter);

const STEAM_A = '76561197960265728';
const STEAM_B = '76561197960265729';

function tokenFor(id: number, email: string) {
  return `Bearer ${signAccessToken(
    { sub: id, email, role: 'player', displayName: email },
    process.env.JWT_SECRET!,
    { expiresInSeconds: 60 },
  )}`;
}
const WITH_STEAM = tokenFor(1, 'a@x.com');
const NO_STEAM = tokenFor(2, 'b@x.com');

beforeAll(async () => {
  ctx.catalogDir = await mkdtemp(path.join(tmpdir(), 'fraghub-skins-catalog-'));
  await writeFile(
    path.join(ctx.catalogDir, 'skins_en.json'),
    JSON.stringify([
      {
        weapon_defindex: 7,
        weapon_name: 'weapon_ak47',
        paint: 44,
        image: '',
        paint_name: 'AK-47 | Case Hardened',
      },
      {
        weapon_defindex: 515,
        weapon_name: 'weapon_knife_butterfly',
        paint: 619,
        image: '',
        paint_name: '★ Butterfly Knife | Doppler',
      },
      {
        weapon_defindex: 500,
        weapon_name: 'weapon_bayonet',
        paint: 409,
        image: '',
        paint_name: '★ Bayonet | Tiger Tooth',
      },
    ]),
  );
  await writeFile(
    path.join(ctx.catalogDir, 'stickers_en.json'),
    JSON.stringify([
      { id: '1', name: 'Sticker | Shooter', image: '' },
      { id: '4521', name: 'Sticker | Outro', image: '' },
    ]),
  );
  await writeFile(
    path.join(ctx.catalogDir, 'keychains_en.json'),
    JSON.stringify([{ id: '12', name: "Charm | Lil' Ava", image: '' }]),
  );
});

beforeEach(() => {
  ctx.skinsOn = true;
  ctx.main = {
    users: [
      { id: 1, email: 'a@x.com', role: 'player', banned_at: null, steam_id: STEAM_A },
      { id: 2, email: 'b@x.com', role: 'player', banned_at: null, steam_id: null },
      { id: 3, email: 'c@x.com', role: 'player', banned_at: null, steam_id: STEAM_B },
    ],
  };
  ctx.skins = {};
});

describe('skins com FRAGHUB_ENABLE_SKINS=0', () => {
  it('não expõe loadout nem catálogo', async () => {
    ctx.skinsOn = false;
    for (const url of [
      '/api/skins/loadout',
      '/api/skins/catalog/index',
      '/api/skins/catalog/skins_en.json',
    ]) {
      const res = await request(app).get(url).set('Authorization', WITH_STEAM);
      expect(res.status).toBe(404);
      expect(res.body.code).toBe('SKINS_DISABLED');
    }
    const patch = await request(app)
      .patch('/api/skins/loadout')
      .set('Authorization', WITH_STEAM)
      .send({ team: 2, index: 7, paint: 44 });
    expect(patch.status).toBe(404);
    expect(ctx.skins).toEqual({});
  });
});

describe('loadout', () => {
  it('exige login', async () => {
    expect((await request(app).get('/api/skins/loadout')).status).toBe(401);
  });

  it('sem Steam vinculada responde 428 STEAM_REQUIRED', async () => {
    const res = await request(app).get('/api/skins/loadout').set('Authorization', NO_STEAM);
    expect(res.status).toBe(428);
    expect(res.body.code).toBe('STEAM_REQUIRED');
  });

  it('PATCH grava só na Steam do próprio jogador (steamid do corpo é ignorado)', async () => {
    const res = await request(app)
      .patch('/api/skins/loadout')
      .set('Authorization', WITH_STEAM)
      .send({
        type: 'weapon',
        team: 2,
        index: 7,
        paint: 44,
        wear: 0.15,
        seed: 12,
        steamid: STEAM_B,
      });
    expect(res.status).toBe(200);
    expect(ctx.skins.wp_player_skins).toHaveLength(1);
    expect(ctx.skins.wp_player_skins![0]).toMatchObject({
      steamid: STEAM_A,
      weapon_team: 2,
      weapon_defindex: 7,
      weapon_paint_id: 44,
    });
    expect(res.body.skins).toHaveLength(1);
  });

  it('agente aceita o modelo do catálogo', async () => {
    const res = await request(app)
      .patch('/api/skins/loadout')
      .set('Authorization', WITH_STEAM)
      .send({ type: 'agents', team: 2, index: 'tm_professional/tm_professional_varf5' });
    expect(res.status).toBe(200);
    expect(ctx.skins.wp_player_agents![0]).toMatchObject({
      steamid: STEAM_A,
      agent_t: 'tm_professional/tm_professional_varf5',
    });
  });

  it('skin de faca salva como weapon grava também o modelo da faca daquele lado', async () => {
    const res = await request(app)
      .patch('/api/skins/loadout')
      .set('Authorization', WITH_STEAM)
      .send({ type: 'weapon', team: 3, index: 515, paint: 619 });
    expect(res.status).toBe(200);
    expect(ctx.skins.wp_player_knife).toEqual([
      { steamid: STEAM_A, weapon_team: 3, knife: 'weapon_knife_butterfly' },
    ]);
    expect(ctx.skins.wp_player_skins![0]).toMatchObject({
      weapon_team: 3,
      weapon_defindex: 515,
      weapon_paint_id: 619,
    });

    await request(app)
      .patch('/api/skins/loadout')
      .set('Authorization', WITH_STEAM)
      .send({ type: 'weapon', team: 3, index: 500, paint: 409 });
    expect(ctx.skins.wp_player_knife).toEqual([
      { steamid: STEAM_A, weapon_team: 3, knife: 'weapon_bayonet' },
    ]);
  });

  it('arma comum não mexe na faca', async () => {
    await request(app)
      .patch('/api/skins/loadout')
      .set('Authorization', WITH_STEAM)
      .send({ type: 'weapon', team: 2, index: 7, paint: 44 });
    expect(ctx.skins.wp_player_knife ?? []).toEqual([]);
  });

  it('team both grava arma, faca e luva nos dois lados', async () => {
    for (const body of [
      { type: 'weapon', team: 'both', index: 515, paint: 619 },
      { type: 'gloves', team: 'both', index: 5032, paint: 10053 },
    ]) {
      const res = await request(app)
        .patch('/api/skins/loadout')
        .set('Authorization', WITH_STEAM)
        .send(body);
      expect(res.status).toBe(200);
    }
    const sides = (rows: Row[] | undefined) => rows!.map((r) => r.weapon_team).sort();
    expect(sides(ctx.skins.wp_player_knife)).toEqual([2, 3]);
    expect(sides(ctx.skins.wp_player_gloves)).toEqual([2, 3]);
    expect(sides(ctx.skins.wp_player_skins!.filter((r) => r.weapon_defindex === 515))).toEqual([
      2, 3,
    ]);
    expect(sides(ctx.skins.wp_player_skins!.filter((r) => r.weapon_defindex === 5032))).toEqual([
      2, 3,
    ]);
  });

  it('stickers e chaveiro gravam no formato do WeaponPaints e voltam lidos no loadout', async () => {
    const res = await request(app)
      .patch('/api/skins/loadout')
      .set('Authorization', WITH_STEAM)
      .send({
        team: 'both',
        index: 7,
        paint: 44,
        stickers: [
          { slot: 0, id: 1 },
          { slot: 3, id: 4521, wear: 0.4 },
        ],
        keychain: { id: 12 },
      });
    expect(res.status).toBe(200);
    for (const team of [2, 3]) {
      expect(ctx.skins.wp_player_skins!.find((r) => r.weapon_team === team)).toMatchObject({
        weapon_sticker_0: '1;0;0;0;0;0;0',
        weapon_sticker_1: '0;0;0;0;0;0;0',
        weapon_sticker_3: '4521;0;0;0;0.4;0;0',
        weapon_sticker_4: '0;0;0;0;0;0;0',
        weapon_keychain: '12;0;0;0;0',
      });
    }
    expect(res.body.skins[0].stickers).toEqual([
      { slot: 0, id: 1, wear: 0 },
      { slot: 3, id: 4521, wear: 0.4 },
    ]);
    expect(res.body.skins[0].keychain).toEqual({ id: 12 });

    // Sem stickers no corpo mantém os gravados; [] e null tiram.
    await request(app)
      .patch('/api/skins/loadout')
      .set('Authorization', WITH_STEAM)
      .send({ team: 2, index: 7, paint: 180 });
    const t2 = () => ctx.skins.wp_player_skins!.find((r) => r.weapon_team === 2)!;
    expect(t2()).toMatchObject({ weapon_paint_id: 180, weapon_sticker_0: '1;0;0;0;0;0;0' });
    await request(app)
      .patch('/api/skins/loadout')
      .set('Authorization', WITH_STEAM)
      .send({ team: 2, index: 7, paint: 180, stickers: [], keychain: null });
    expect(t2()).toMatchObject({
      weapon_sticker_0: '0;0;0;0;0;0;0',
      weapon_keychain: '0;0;0;0;0',
    });
  });

  it.each([
    ['sticker fora do catálogo', { team: 2, index: 7, paint: 44, stickers: [{ slot: 0, id: 99 }] }],
    ['chaveiro fora do catálogo', { team: 2, index: 7, paint: 44, keychain: { id: 99 } }],
    ['sticker em faca', { team: 2, index: 515, paint: 619, stickers: [{ slot: 0, id: 1 }] }],
    ['chaveiro em luva', { type: 'gloves', team: 2, index: 5032, paint: 1, keychain: { id: 12 } }],
  ])('PATCH recusa %s com 400', async (_name, body) => {
    const res = await request(app)
      .patch('/api/skins/loadout')
      .set('Authorization', WITH_STEAM)
      .send(body);
    expect(res.status).toBe(400);
    expect(ctx.skins.wp_player_skins ?? []).toEqual([]);
  });

  it('agente não aceita team both', async () => {
    const res = await request(app)
      .patch('/api/skins/loadout')
      .set('Authorization', WITH_STEAM)
      .send({ type: 'agents', team: 'both', index: 'tm_professional/tm_professional_varf5' });
    expect(res.status).toBe(400);
    expect(ctx.skins).toEqual({});
  });

  it.each([
    ['wear fora de 0..1', { team: 2, index: 7, paint: 44, wear: 5 }],
    ['time inválido', { team: 1, index: 7, paint: 44 }],
    ['nametag longa demais', { team: 2, index: 7, paint: 44, nametag: 'x'.repeat(129) }],
    [
      'agente com caracteres estranhos',
      { type: 'agents', team: 2, index: "x'; DROP TABLE users;--" },
    ],
    [
      'sticker em slot fora de 0..4',
      { team: 2, index: 7, paint: 44, stickers: [{ slot: 5, id: 1 }] },
    ],
    ['faca sem prefixo weapon_', { type: 'knifes', team: 2, index: 507, knifeName: 'karambit' }],
  ])('PATCH rejeita %s com 422', async (_name, body) => {
    const res = await request(app)
      .patch('/api/skins/loadout')
      .set('Authorization', WITH_STEAM)
      .send(body);
    expect(res.status).toBe(422);
    expect(ctx.skins).toEqual({});
  });

  it('PATCH tem rate limit por jogador', async () => {
    const send = () =>
      request(app)
        .patch('/api/skins/loadout')
        .set('Authorization', tokenFor(3, 'c@x.com'))
        .send({ team: 3, index: 7, paint: 44 });
    for (let i = 0; i < 40; i++) expect((await send()).status).toBe(200);
    expect((await send()).status).toBe(429);
  });
});

describe('catálogo', () => {
  it('lista e serve os JSON do diretório configurado', async () => {
    const idx = await request(app).get('/api/skins/catalog/index');
    expect(idx.body.files).toEqual(['keychains_en.json', 'skins_en.json', 'stickers_en.json']);
    const file = await request(app).get('/api/skins/catalog/skins_en.json');
    expect(file.status).toBe(200);
    expect(file.body[0].paint).toBe(44);
  });

  it('não sai do diretório', async () => {
    const res = await request(app).get('/api/skins/catalog/..%2F..%2Fpackage.json');
    expect(res.status).toBe(400);
  });
});

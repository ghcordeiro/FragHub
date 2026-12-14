import express from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { signAccessToken } from '../services/tokenService';

type Row = Record<string, unknown>;

const ctx = vi.hoisted(() => ({ users: [] as Row[] }));

// Knex de mentira, só o que o auth e o PATCH /players/me usam: where().first() e where().update().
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

const AUTH = `Bearer ${signAccessToken(
  { sub: 1, email: 'a@x.com', role: 'player', displayName: 'Fulano' },
  process.env.JWT_SECRET!,
  { expiresInSeconds: 60 },
)}`;
const uid = (n: number) => `${String(n).padStart(27, 'A')}=`;

const patch = (body: unknown) =>
  request(app).patch('/api/players/me').set('Authorization', AUTH).send(body);

beforeEach(() => {
  ctx.users = [
    {
      id: 1,
      email: 'a@x.com',
      role: 'player',
      display_name: 'Fulano',
      elo_rating: 1000,
      steam_id: null,
      teamspeak_uid: uid(1), // um UID só, como a 012 deixou
      banned_at: null,
    },
  ];
});

describe('PATCH /players/me teamspeakUids', () => {
  it('salva 2 UIDs separados por vírgula e devolve a lista', async () => {
    const res = await patch({ teamspeakUids: [uid(1), ` ${uid(2)} `] });
    expect(res.status).toBe(200);
    expect(res.body.teamspeakUids).toEqual([uid(1), uid(2)]);
    expect(ctx.users[0].teamspeak_uid).toBe(`${uid(1)},${uid(2)}`);
  });

  it('lista vazia desvincula', async () => {
    const res = await patch({ teamspeakUids: [] });
    expect(res.status).toBe(200);
    expect(res.body.teamspeakUids).toEqual([]);
    expect(ctx.users[0].teamspeak_uid).toBeNull();
  });

  it('recusa UID inválido, duplicado ou mais de 5', async () => {
    expect((await patch({ teamspeakUids: ['a,b'] })).status).toBe(422);
    expect((await patch({ teamspeakUids: [uid(1), uid(1)] })).status).toBe(422);
    expect((await patch({ teamspeakUids: [1, 2, 3, 4, 5, 6].map(uid) })).status).toBe(422);
    expect(ctx.users[0].teamspeak_uid).toBe(uid(1));
  });
});

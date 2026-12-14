import express from 'express';
import type { Knex } from 'knex';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { signAccessToken } from '../services/tokenService';

const USER = { id: 7, email: 'eve@example.com', role: 'player', banned_at: null };

vi.mock('../db', () => ({
  db: () => ({ where: () => ({ first: async () => USER }) }),
}));

vi.mock('../services/queueService', () => ({
  getQueueStatus: vi.fn(async (userId: number) => ({ inQueue: false, userId })),
}));

import { createQueueRouter } from './queue';

const app = express();
app.use(express.json());
app.use('/api/queue', createQueueRouter({} as Knex));

describe('GET /api/queue/status', () => {
  it('responde 401 sem token', async () => {
    expect((await request(app).get('/api/queue/status')).status).toBe(401);
  });

  it('responde 200 com access token válido', async () => {
    const token = signAccessToken(
      { sub: USER.id, email: USER.email, role: USER.role, displayName: 'eve' },
      process.env.JWT_SECRET!,
      { expiresInSeconds: 60 },
    );
    const res = await request(app)
      .get('/api/queue/status')
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ userId: USER.id });
  });
});

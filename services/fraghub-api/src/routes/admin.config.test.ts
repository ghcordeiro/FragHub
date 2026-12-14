import express from 'express';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const ctx = vi.hoisted(() => ({
  url: 'http://fraghub-power.test' as string | undefined,
  audit: [] as unknown[],
}));

vi.mock('../db', () => ({ db: () => ({}) }));

vi.mock('../middleware/adminAuth', () => ({
  requireAdmin:
    () => (req: express.Request, _res: express.Response, next: express.NextFunction) => {
      req.user = { id: 1, role: 'admin' } as express.Request['user'];
      next();
    },
  captureIp: () => '127.0.0.1',
}));

vi.mock('../services/adminService', () => ({
  createAuditLog: async (...args: unknown[]) => {
    ctx.audit.push(args);
  },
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

import adminRouter from './admin';

const app = express();
app.use(express.json());
app.use('/api/admin', adminRouter);

let fetchMock: ReturnType<typeof vi.fn>;
const responder = (status: number, body: unknown) =>
  fetchMock.mockResolvedValueOnce(new Response(JSON.stringify(body), { status }));

beforeEach(() => {
  ctx.url = 'http://fraghub-power.test';
  ctx.audit = [];
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => vi.unstubAllGlobals());

describe('Plugin Config delegado ao fraghub-power', () => {
  it('GET lê pela VM com o token do lab e devolve a nota', async () => {
    responder(200, { conteudo: 'matchzy_x 1\n', nota: 'aviso' });
    const res = await request(app).get('/api/admin/servers/cs2/config/matchzy');
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      plugin: 'matchzy',
      content: 'matchzy_x 1\n',
      note: 'aviso',
    });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('http://fraghub-power.test/config/matchzy');
    expect(init.method).toBe('GET');
    expect(init.headers.authorization).toBe('Bearer segredo-do-lab');
  });

  it('VM desligada vira 409 SERVER_OFF; ligando vira 503', async () => {
    responder(409, { erro: 'servidor desligado' });
    const off = await request(app).get('/api/admin/servers/cs2/config/matchzy');
    expect(off.status).toBe(409);
    expect(off.body).toEqual({ error: 'Ligue o servidor para editar', code: 'SERVER_OFF' });

    responder(503, { erro: 'servidor ligando' });
    const put = await request(app)
      .put('/api/admin/servers/cs2/config/matchzy')
      .send({ content: 'x' });
    expect(put.status).toBe(503);
    expect(put.body.code).toBe('SERVER_STARTING');
    expect(ctx.audit).toHaveLength(0);
  });

  it('PUT manda só o conteúdo, grava auditoria e diz se aplicou', async () => {
    responder(200, { salvo: true, aplicado: true, comando: 'exec MatchZy/config_override.cfg' });
    const res = await request(app)
      .put('/api/admin/servers/cs2/config/matchzy')
      .send({ content: 'matchzy_x 2\n', path: '/etc/passwd' });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ success: true, applied: true });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('http://fraghub-power.test/config/matchzy');
    expect(init.method).toBe('PUT');
    expect(JSON.parse(init.body)).toEqual({ conteudo: 'matchzy_x 2\n' });
    expect(ctx.audit).toHaveLength(1);
  });

  it('slug estranho não sai da API; power fora do ar = 502', async () => {
    const res = await request(app).get('/api/admin/servers/cs2/config/..%2Fetc');
    expect(res.status).toBe(404);
    expect(fetchMock).not.toHaveBeenCalled();

    fetchMock.mockRejectedValueOnce(new Error('ECONNREFUSED'));
    const down = await request(app).get('/api/admin/servers/cs2/config/matchzy');
    expect(down.status).toBe(502);
  });

  it('PUT sem conteúdo ou grande demais não chama o power', async () => {
    expect((await request(app).put('/api/admin/servers/cs2/config/matchzy').send({})).status).toBe(
      400,
    );
    const big = await request(app)
      .put('/api/admin/servers/cs2/config/matchzy')
      .send({ content: 'a'.repeat(300 * 1024) });
    expect(big.status).toBe(413);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

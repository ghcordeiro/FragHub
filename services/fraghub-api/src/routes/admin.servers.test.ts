import express from 'express';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { formatUptime, remoteView } from '../services/serverService';

const ctx = vi.hoisted(() => ({
  url: 'http://fraghub-power.test' as string | undefined,
  audit: [] as unknown[][],
}));

vi.mock('../db', () => ({
  db: () => ({ where: () => ({ first: async () => ({ id: 1, display_name: 'Gui' }) }) }),
}));

vi.mock('../middleware/adminAuth', () => ({
  requireAdmin:
    () => (req: express.Request, _res: express.Response, next: express.NextFunction) => {
      req.user = { id: 1, role: 'admin' } as express.Request['user'];
      next();
    },
  captureIp: () => '127.0.0.1',
}));

vi.mock('../middleware/rateLimits', () => {
  const pass = (_req: unknown, _res: unknown, next: () => void) => next();
  return { adminRateLimiter: pass, rconRateLimiter: pass };
});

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

const STATUS = {
  estado: 'online',
  vm: 'RUNNING',
  jogadores: 3,
  maxJogadores: 12,
  mapa: 'de_mirage',
  ip: 'jogo.x',
  porta: 27015,
  senha: 'nao-vaza',
  ligadoPor: 'TS:Gui',
  ligadoEm: '2026-12-14T22:00:00.000Z',
  usoHojeMin: 40,
  tetoMin: 360,
};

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

describe('remoteView', () => {
  const now = Date.parse('2026-12-14T23:30:00.000Z');

  it('online com uptime desde o ligadoEm, sem senha nem IP', () => {
    const v = remoteView(STATUS, now);
    expect(v).toEqual({
      id: 'cs2',
      name: 'CS2',
      status: 'online',
      vm: 'RUNNING',
      players_connected: 3,
      max_players: 12,
      map: 'de_mirage',
      uptime: '1h 30m',
      remote: true,
    });
  });

  it('ligando, desligando e desligado; desligado sem uptime', () => {
    expect(remoteView({ ...STATUS, estado: 'ligando', vm: 'STARTING' }, now).status).toBe(
      'starting',
    );
    expect(remoteView({ ...STATUS, estado: 'desligando' }, now).status).toBe('stopping');
    const off = remoteView({ ...STATUS, estado: 'desligado', vm: 'STOPPED', ligadoEm: null }, now);
    expect(off).toMatchObject({ status: 'offline', uptime: null });
    expect(remoteView({ ...STATUS, estado: 'terminated' }, now).status).toBe('offline');
  });

  it('formatUptime', () => {
    expect(formatUptime(0)).toBe('0h 0m');
    expect(formatUptime(125 * 60000)).toBe('2h 5m');
  });
});

describe('Servidores pelo fraghub-power (lab)', () => {
  it('GET /servers lista só o CS2 com o estado do power', async () => {
    responder(200, STATUS);
    const res = await request(app).get('/api/admin/servers');
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0]).toMatchObject({ id: 'cs2', status: 'online', remote: true });
    expect(JSON.stringify(res.body)).not.toContain('nao-vaza');
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('http://fraghub-power.test/status');
    expect(init.headers.authorization).toBe('Bearer segredo-do-lab');
  });

  it('power fora do ar vira 502 na listagem', async () => {
    fetchMock.mockRejectedValueOnce(new Error('ECONNREFUSED'));
    const res = await request(app).get('/api/admin/servers');
    expect(res.status).toBe(502);
  });

  it('ligar, desligar e reiniciar chamam o power com quem e gravam auditoria', async () => {
    responder(200, { ...STATUS, estado: 'ligando', vm: 'STARTING', jaEstava: false });
    const ligar = await request(app).post('/api/admin/servers/cs2/start');
    expect(ligar.status).toBe(200);
    expect(ligar.body.data.server).toMatchObject({ status: 'starting' });

    responder(200, { reiniciando: true });
    expect((await request(app).post('/api/admin/servers/cs2/restart')).status).toBe(200);

    responder(200, { ...STATUS, estado: 'desligando' });
    expect((await request(app).post('/api/admin/servers/cs2/stop')).status).toBe(200);

    expect(fetchMock.mock.calls.map(([u]) => u)).toEqual([
      'http://fraghub-power.test/ligar',
      'http://fraghub-power.test/reiniciar',
      'http://fraghub-power.test/desligar',
    ]);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ quem: 'portal:Gui' });
    expect(ctx.audit.map((a) => a[2])).toEqual(['server_start', 'server_restart', 'server_stop']);
  });

  it('reiniciar com a VM desligada repassa o 409 sem auditoria', async () => {
    responder(409, { erro: 'servidor desligado: ligue para reiniciar' });
    const res = await request(app).post('/api/admin/servers/cs2/restart');
    expect(res.status).toBe(409);
    expect(res.body.error).toMatch(/ligue para reiniciar/);
    expect(ctx.audit).toHaveLength(0);
  });

  it('CS:GO não existe no lab', async () => {
    const res = await request(app).post('/api/admin/servers/csgo/start');
    expect(res.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('RCON vai ao power já validado; comando fora da lista nem sai da API', async () => {
    responder(200, { saida: 'hostname: FragHub\nplayers : 0 humans' });
    const ok = await request(app)
      .post('/api/admin/servers/cs2/rcon')
      .send({ command: '  status ' });
    expect(ok.status).toBe(200);
    expect(ok.body.data).toEqual({
      output: 'hostname: FragHub\nplayers : 0 humans',
      command_sanitized: 'status',
    });
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ comando: 'status' });
    expect(ctx.audit[0][2]).toBe('rcon_command');

    const bloqueado = await request(app)
      .post('/api/admin/servers/cs2/rcon')
      .send({ command: 'status; quit' });
    expect(bloqueado.status).toBe(400);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('RCON com a VM desligada vira 409', async () => {
    responder(409, { erro: 'servidor desligado: ligue para usar o console' });
    const res = await request(app).post('/api/admin/servers/cs2/rcon').send({ command: 'status' });
    expect(res.status).toBe(409);
  });
});

describe('Sem fraghub-power (instalador)', () => {
  it('lista só o CS2 quando o CS:GO não tem RCON configurado', async () => {
    ctx.url = undefined;
    vi.stubEnv('RCON_PASSWORD_CSGO', '');
    const res = await request(app).get('/api/admin/servers');
    expect(res.status).toBe(200);
    expect(res.body.data.map((s: { id: string }) => s.id)).toEqual(['cs2']);
    expect(res.body.data[0].remote).toBe(false);
    vi.stubEnv('RCON_PASSWORD_CSGO', 'x');
    const com = await request(app).get('/api/admin/servers');
    expect(com.body.data.map((s: { id: string }) => s.id)).toEqual(['cs2', 'csgo']);
    vi.unstubAllEnvs();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

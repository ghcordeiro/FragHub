import { describe, it, expect } from 'vitest';
import express from 'express';
import request from 'supertest';
import { createApp, type AppConfig } from './app.js';

const TOKEN = 'a'.repeat(40);

// Wraps the panel so the socket looks like it comes from `remoteAddress`
// (supertest always connects from 127.0.0.1).
function appFrom(remoteAddress: string, cfg: Partial<AppConfig> = {}) {
  const outer = express();
  outer.use((req, _res, next) => {
    Object.defineProperty(req.socket, 'remoteAddress', { value: remoteAddress, configurable: true });
    next();
  });
  outer.use(createApp({ token: TOKEN, ...cfg }));
  return outer;
}

const basic = (password: string) => `Basic ${Buffer.from(`admin:${password}`).toString('base64')}`;

describe('LAN filter vs X-Forwarded-For', () => {
  it('blocks a public client that forges X-Forwarded-For with a private IP', async () => {
    const res = await request(appFrom('203.0.113.7')).get('/health').set('X-Forwarded-For', '10.0.0.1');
    expect(res.status).toBe(403);
  });

  it('still blocks the forged header when a loopback proxy is trusted', async () => {
    const res = await request(appFrom('203.0.113.7', { trustProxy: 'loopback' }))
      .get('/health')
      .set('X-Forwarded-For', '10.0.0.1');
    expect(res.status).toBe(403);
  });

  it('uses the client IP sent by a trusted loopback proxy', async () => {
    const res = await request(appFrom('127.0.0.1', { trustProxy: 'loopback' }))
      .get('/health')
      .set('X-Forwarded-For', '203.0.113.7');
    expect(res.status).toBe(403);
  });

  it('allows a LAN client on /health without a token', async () => {
    const res = await request(appFrom('192.168.1.20')).get('/health');
    expect(res.status).toBe(200);
  });
});

describe('token auth', () => {
  const lan = () => appFrom('192.168.1.20');

  it('rejects requests without credentials', async () => {
    const res = await request(lan()).get('/api/system');
    expect(res.status).toBe(401);
    expect(res.headers['www-authenticate']).toMatch(/^Basic/);
  });

  it('rejects a wrong token, including a prefix of the right one', async () => {
    for (const auth of [`Bearer ${'b'.repeat(40)}`, `Bearer ${TOKEN.slice(0, 39)}`, basic('nope'), 'Bearer', 'Basic !!!']) {
      const res = await request(lan()).get('/api/system').set('Authorization', auth);
      expect(res.status, auth).toBe(401);
    }
  });

  it('accepts the token as Bearer or as Basic password', async () => {
    for (const auth of [`Bearer ${TOKEN}`, basic(TOKEN)]) {
      const res = await request(lan()).get('/api/system').set('Authorization', auth);
      expect(res.status, auth).toBe(200);
    }
  });

  it('protects state-changing routes', async () => {
    const res = await request(lan()).post('/api/services/nginx/stop');
    expect(res.status).toBe(401);
  });

  it('refuses to build with a short token', () => {
    expect(() => createApp({ token: 'short' })).toThrow(/SYSADMIN_TOKEN/);
  });
});

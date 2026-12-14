import type { Request, Response } from 'express';
import { Router } from 'express';
import { loadEnv } from '../config/env';
import { db } from '../db';
import logger from '../logger';
import { authMiddleware, requireRole } from '../middleware/auth';
import { verifyAccessToken } from '../services/tokenService';

/**
 * Noite de jogo: estado e liga/desliga da VM do CS2, pelo serviço fraghub-power do lab
 * (GAME_NIGHT_POWER_URL + GAME_NIGHT_POWER_TOKEN). Status é público; a senha do servidor só vai
 * para quem está logado; ligar/desligar só admin e organizador.
 */

export const ORGANIZER_ROLES = ['admin', 'organizer'];

interface PowerStatus {
  estado: string;
  jogadores: number;
  maxJogadores: number | null;
  mapa: string | null;
  ip: string;
  porta: number;
  senha?: string;
  ligadoPor: string | null;
  ligadoEm: string | null;
  usoHojeMin: number;
  tetoMin: number;
}

class PowerError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

async function power(path: string, method = 'GET', body?: unknown): Promise<PowerStatus> {
  const env = loadEnv();
  if (!env.GAME_NIGHT_POWER_URL || !env.GAME_NIGHT_POWER_TOKEN) {
    throw new PowerError(503, 'Noite de jogo não configurada');
  }
  const res = await fetch(`${env.GAME_NIGHT_POWER_URL.replace(/\/+$/, '')}${path}`, {
    method,
    headers: {
      authorization: `Bearer ${env.GAME_NIGHT_POWER_TOKEN}`,
      'content-type': 'application/json',
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(20000),
  }).catch(() => {
    throw new PowerError(502, 'Serviço de liga/desliga fora do ar');
  });
  const json = (await res.json().catch(() => ({}))) as PowerStatus & { erro?: string };
  if (!res.ok) {
    // 429 = teto do dia; o resto vira 502 (o problema é do serviço, não do pedido).
    throw new PowerError(
      res.status === 429 ? 429 : 502,
      json.erro ?? `fraghub-power ${res.status}`,
    );
  }
  return json;
}

/** Usuário do token, se houver um válido (mesmas checagens do authMiddleware). */
async function optionalUser(req: Request): Promise<{ role: string } | null> {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) return null;
  try {
    const payload = verifyAccessToken(header.slice(7).trim(), loadEnv().JWT_SECRET);
    const user = await db('users').where({ id: payload.sub }).first();
    if (
      !user ||
      user.banned_at != null ||
      user.email !== payload.email ||
      user.role !== payload.role
    )
      return null;
    return { role: user.role };
  } catch {
    return null;
  }
}

function view(s: PowerStatus, role: string | null) {
  const logged = role !== null;
  return {
    estado: s.estado,
    jogadores: s.jogadores,
    maxJogadores: s.maxJogadores,
    mapa: s.mapa,
    connect: `connect ${s.ip}:${s.porta}${logged && s.senha ? `; password ${s.senha}` : ''}`,
    ligadoPor: logged ? s.ligadoPor : null,
    ligadoEm: s.ligadoEm,
    usoHojeMin: s.usoHojeMin,
    tetoMin: s.tetoMin,
    podeControlar: role !== null && ORGANIZER_ROLES.includes(role),
  };
}

function fail(res: Response, e: unknown) {
  if (e instanceof PowerError) {
    res.status(e.status).json({ error: e.message });
    return;
  }
  logger.error('[GAME-NIGHT]', e);
  res.status(500).json({ error: 'Internal server error' });
}

const router = Router();

router.get('/status', async (req: Request, res: Response) => {
  try {
    const user = await optionalUser(req);
    res.json(view(await power('/status'), user?.role ?? null));
  } catch (e) {
    fail(res, e);
  }
});

for (const acao of ['ligar', 'desligar'] as const) {
  router.post(
    `/${acao}`,
    authMiddleware,
    requireRole(...ORGANIZER_ROLES),
    async (req: Request, res: Response) => {
      try {
        const row = await db('users').where({ id: req.user!.id }).first();
        const quem = `portal:${row?.display_name ?? req.user!.email}`;
        logger.info(`[GAME-NIGHT] ${acao} por ${quem}`);
        res.json(view(await power(`/${acao}`, 'POST', { quem }), req.user!.role));
      } catch (e) {
        fail(res, e);
      }
    },
  );
}

export default router;

import type { Request, Response } from 'express';
import { Router } from 'express';
import { loadEnv } from '../config/env';
import { db } from '../db';
import logger from '../logger';
import { authMiddleware, requireRole } from '../middleware/auth';
import { power, PowerError, type PowerStatus } from '../services/gamePower';
import { verifyAccessToken } from '../services/tokenService';

/**
 * Noite de jogo: estado e liga/desliga da VM do CS2, pelo serviço fraghub-power do lab
 * (GAME_NIGHT_POWER_URL + GAME_NIGHT_POWER_TOKEN). Status é público; a senha do servidor só vai
 * para quem está logado; ligar/desligar só admin e organizador.
 */

export const ORGANIZER_ROLES = ['admin', 'organizer'];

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

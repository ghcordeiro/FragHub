import type { NextFunction, Request, Response } from 'express';
import { db } from '../db';

/** Deve estar depois de `authMiddleware`; preenche `req.steamId64` quando o utilizador já vinculou Steam. */
export async function steamLinkedMiddleware(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const uid = req.user?.id;
  if (!uid) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }
  try {
    const row = await db('users').select('steam_id').where({ id: uid }).first();
    const sid = row?.steam_id as string | null | undefined;
    if (!sid || sid.trim() === '') {
      res.status(428).json({
        error: 'Steam account must be linked to manage skins.',
        code: 'STEAM_REQUIRED',
      });
      return;
    }
    if (!/^\d{17}$/.test(sid)) {
      res.status(500).json({
        error: 'Invalid Steam ID stored for account.',
        code: 'STEAM_FORMAT',
      });
      return;
    }
    req.steamId64 = sid;
    next();
  } catch (e) {
    next(e);
  }
}

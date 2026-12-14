import type { NextFunction, Request, Response } from 'express';
import { Router } from 'express';
import { authMiddleware } from '../middleware/auth';
import { skinsWriteLimiter } from '../middleware/rateLimits';
import { steamLinkedMiddleware } from '../middleware/steamLinked';
import { loadEnv } from '../config/env';
import { skinsDb } from '../db';
import logger from '../logger';
import { skinsLoadoutPatchSchema } from '../skins/domain';
import { applySkinsLoadoutPatch, getWeaponPaintsLoadout } from '../services/skinsService';
import { listSkinCatalogFiles, readSkinCatalogFile } from '../services/skinsCatalogService';

const router = Router();

// Skins desligadas (padrão): nada de loadout nem catálogo; o portal mostra o aviso pelo código.
router.use((_req: Request, res: Response, next: NextFunction) => {
  if (!loadEnv().FRAGHUB_ENABLE_SKINS) {
    res.status(404).json({ error: 'Skins desligadas neste servidor', code: 'SKINS_DISABLED' });
    return;
  }
  next();
});

// Com FRAGHUB_ENABLE_SKINS=1 o skinsDb existe (db/index.ts).
function wp() {
  return skinsDb!;
}

router.get('/catalog/index', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const files = await listSkinCatalogFiles();
    res.status(200).json({ files });
  } catch (e) {
    next(e);
  }
});

router.get('/catalog/:filename', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const data = await readSkinCatalogFile(req.params.filename ?? '');
    res.status(200).json(data);
  } catch (e) {
    const err = e as NodeJS.ErrnoException & { code?: string };
    if (err.code === 'INVALID_NAME') {
      res.status(400).json({ error: 'Invalid catalog filename' });
      return;
    }
    if (err.code === 'ENOENT') {
      res.status(404).json({ error: 'Catalog file not found' });
      return;
    }
    if (e instanceof SyntaxError) {
      res.status(500).json({ error: 'Catalog file corrupt (invalid JSON)' });
      return;
    }
    next(e);
  }
});

router.get(
  '/loadout',
  authMiddleware,
  steamLinkedMiddleware,
  async (req: Request, res: Response, next: NextFunction) => {
    const steam = req.steamId64!;
    try {
      const loadout = await getWeaponPaintsLoadout(wp(), steam);
      res.status(200).json(loadout);
    } catch (e) {
      next(e);
    }
  },
);

router.patch(
  '/loadout',
  authMiddleware,
  steamLinkedMiddleware,
  skinsWriteLimiter,
  async (req: Request, res: Response, next: NextFunction) => {
    const parsed = skinsLoadoutPatchSchema.safeParse(req.body);
    if (!parsed.success) {
      res
        .status(422)
        .json({ error: 'Validation failed', details: parsed.error.flatten().fieldErrors });
      return;
    }
    const steam = req.steamId64!;
    try {
      await wp().transaction(async (trx) => {
        await applySkinsLoadoutPatch(trx, steam, parsed.data);
      });
      const loadout = await getWeaponPaintsLoadout(wp(), steam);
      res.status(200).json(loadout);
    } catch (e) {
      const err = e as { code?: string };
      if (err.code === 'BAD_REQUEST') {
        res.status(400).json({ error: (e as Error).message ?? 'Bad request' });
        return;
      }
      logger.error('[SKINS] loadout patch failed', e);
      next(e);
    }
  },
);

export default router;

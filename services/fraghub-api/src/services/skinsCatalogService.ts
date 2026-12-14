import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { loadEnv } from '../config/env';
import logger from '../logger';

const CATALOG_FILE_RE = /^[\w][\w.-]*\.json$/;

export function resolveSkinsCatalogDir(): string {
  const env = loadEnv();
  if (env.SKINS_CATALOG_PATH) {
    return path.resolve(env.SKINS_CATALOG_PATH);
  }
  return path.resolve(__dirname, '..', '..', 'assets', 'skins-catalog');
}

export async function listSkinCatalogFiles(): Promise<string[]> {
  const dir = resolveSkinsCatalogDir();
  try {
    const st = await stat(dir);
    if (!st.isDirectory()) {
      logger.warn(`[SKINS] Catalog path is not a directory: ${dir}`);
      return [];
    }
    const names = await readdir(dir);
    return names.filter((n) => CATALOG_FILE_RE.test(n)).sort((a, b) => a.localeCompare(b));
  } catch (e) {
    logger.warn(`[SKINS] Catalog directory missing or unreadable: ${dir}`, e);
    return [];
  }
}

export async function readSkinCatalogFile(filename: string): Promise<unknown> {
  const base = path.basename(filename);
  if (base !== filename || !CATALOG_FILE_RE.test(base)) {
    throw Object.assign(new Error('invalid_catalog_filename'), { code: 'INVALID_NAME' });
  }
  const dir = resolveSkinsCatalogDir();
  const full = path.join(dir, base);
  const resolved = path.resolve(full);
  if (path.dirname(resolved) !== path.resolve(dir)) {
    throw Object.assign(new Error('path_traversal'), { code: 'INVALID_NAME' });
  }
  const raw = await readFile(resolved, 'utf8');
  return JSON.parse(raw) as unknown;
}

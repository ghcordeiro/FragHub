import type { Knex } from 'knex';
import logger from '../logger';
import { readSkinCatalogFile } from './skinsCatalogService';
import type { SkinsLoadoutPatchBody } from '../skins/domain';
import {
  DEFAULT_KEYCHAIN_SLOT,
  defaultStickerTuple,
  keychainColumn,
  parseKeychain,
  parseStickers,
  stickerColumns,
  type SkinsItemType,
  type StickerInput,
  type WeaponTeam,
} from '../skins/domain';

export type WpPlayerSkinRow = {
  steamid: string;
  weapon_team: number;
  weapon_defindex: number;
  weapon_paint_id: number;
  weapon_wear: number;
  weapon_seed: number;
  weapon_nametag: string | null;
  weapon_stattrak: number;
  weapon_stattrak_count: number;
  weapon_sticker_0: string;
  weapon_sticker_1: string;
  weapon_sticker_2: string;
  weapon_sticker_3: string;
  weapon_sticker_4: string;
  weapon_keychain: string;
};

function toIntPaint(paint: unknown): number {
  if (typeof paint === 'number' && Number.isFinite(paint)) {
    return paint;
  }
  if (typeof paint === 'string' && paint.trim() !== '' && !Number.isNaN(Number(paint))) {
    return Number.parseInt(paint, 10);
  }
  throw new Error('paint_not_numeric');
}

function wearOrDefault(value: number | undefined): number {
  return value !== undefined && Number.isFinite(value) ? value : 0.000001;
}

let knifeNamesByDefindex: Promise<Map<number, string>> | undefined;

/** defindex -> `weapon_knife_*`/`weapon_bayonet`, lido uma vez do `skins_en.json` do catálogo. */
function knifeNames(): Promise<Map<number, string>> {
  knifeNamesByDefindex ??= readSkinCatalogFile('skins_en.json')
    .then((rows) => {
      const m = new Map<number, string>();
      for (const r of rows as Array<{ weapon_defindex?: unknown; weapon_name?: unknown }>) {
        const name = r.weapon_name;
        if (
          typeof r.weapon_defindex === 'number' &&
          typeof name === 'string' &&
          (name.startsWith('weapon_knife') || name === 'weapon_bayonet')
        ) {
          m.set(r.weapon_defindex, name);
        }
      }
      return m;
    })
    .catch((e: unknown) => {
      logger.warn('[SKINS] skins_en.json indisponível; modelo da faca não será gravado', e);
      knifeNamesByDefindex = undefined;
      return new Map<number, string>();
    });
  return knifeNamesByDefindex;
}

const catalogIdSets = new Map<string, Promise<Set<number>>>();

/** Ids (`id`) de um JSON do catálogo, lidos uma vez; falha de leitura não fica em cache. */
function catalogIds(file: string): Promise<Set<number>> {
  let ids = catalogIdSets.get(file);
  if (!ids) {
    ids = readSkinCatalogFile(file).then(
      (rows) => new Set((rows as Array<{ id?: unknown }>).map((r) => Number(r.id))),
    );
    ids.catch(() => catalogIdSets.delete(file));
    catalogIdSets.set(file, ids);
  }
  return ids;
}

const badRequest = (message: string) => Object.assign(new Error(message), { code: 'BAD_REQUEST' });

/** Stickers e chaveiro só existem em arma; faca e luvas não têm. */
function rejectAddons(raw: SkinsLoadoutPatchBody): void {
  if ((raw.stickers && raw.stickers.length > 0) || raw.keychain) {
    throw badRequest('stickers_only_on_weapons');
  }
}

/** Colunas de sticker/chaveiro a gravar; vazio quando o pedido não mexe neles. */
async function addonColumns(raw: SkinsLoadoutPatchBody): Promise<Record<string, string>> {
  const cols: Record<string, string> = {};
  if (raw.stickers) {
    const known = await catalogIds('stickers_en.json');
    if (raw.stickers.some((s: StickerInput) => !known.has(s.id))) {
      throw badRequest('unknown_sticker');
    }
    Object.assign(cols, stickerColumns(raw.stickers));
  }
  if (raw.keychain !== undefined) {
    if (raw.keychain && !(await catalogIds('keychains_en.json')).has(raw.keychain.id)) {
      throw badRequest('unknown_keychain');
    }
    cols.weapon_keychain = keychainColumn(raw.keychain);
  }
  return cols;
}

/** Espelha ramos de `update.php` no site ServerMix. */
export async function applySkinsLoadoutPatch(
  trx: Knex,
  steamId: string,
  raw: SkinsLoadoutPatchBody,
): Promise<void> {
  const type: SkinsItemType = raw.type ?? 'weapon';
  if (raw.team === 'both') {
    // Agente tem modelo próprio de cada lado (TR/CT): não existe "ambos".
    if (type === 'agents') {
      throw Object.assign(new Error('agent_team_required'), { code: 'BAD_REQUEST' });
    }
    await applySkinsLoadoutPatch(trx, steamId, { ...raw, team: 2 });
    await applySkinsLoadoutPatch(trx, steamId, { ...raw, team: 3 });
    return;
  }
  const team: WeaponTeam = raw.team;

  if (type === 'gloves') {
    rejectAddons(raw);
    const paintVal = raw.paint;
    const paintStr = typeof paintVal === 'string' ? paintVal : '';

    if (paintStr === 'ct') {
      await trx('wp_player_gloves').where({ steamid: steamId, weapon_team: 3 }).delete();
      return;
    }
    if (paintStr === 't') {
      await trx('wp_player_gloves').where({ steamid: steamId, weapon_team: 2 }).delete();
      return;
    }

    const defindex = typeof raw.index === 'number' ? raw.index : Number.NaN;
    if (!Number.isFinite(defindex)) {
      throw Object.assign(new Error('invalid_gloves_index'), { code: 'BAD_REQUEST' });
    }
    const glovePaint = toIntPaint(raw.paint);

    const existing = await trx('wp_player_gloves')
      .where({ steamid: steamId, weapon_team: team })
      .first();
    if (existing) {
      await trx('wp_player_gloves')
        .where({ steamid: steamId, weapon_team: team })
        .update({ weapon_defindex: defindex });
    } else {
      await trx('wp_player_gloves').insert({
        steamid: steamId,
        weapon_team: team,
        weapon_defindex: defindex,
      });
    }

    await trx('wp_player_skins')
      .where({ steamid: steamId, weapon_team: team, weapon_defindex: defindex })
      .delete();

    const stickers = defaultStickerTuple();
    await trx('wp_player_skins').insert({
      steamid: steamId,
      weapon_team: team,
      weapon_defindex: defindex,
      weapon_paint_id: glovePaint,
      weapon_wear: wearOrDefault(raw.wear),
      weapon_seed: raw.seed ?? 0,
      weapon_nametag: raw.nametag ?? null,
      weapon_stattrak: raw.stattrak ?? 0,
      weapon_stattrak_count: 0,
      weapon_sticker_0: stickers[0]!,
      weapon_sticker_1: stickers[1]!,
      weapon_sticker_2: stickers[2]!,
      weapon_sticker_3: stickers[3]!,
      weapon_sticker_4: stickers[4]!,
      weapon_keychain: DEFAULT_KEYCHAIN_SLOT,
    });
    return;
  }

  if (type === 'agents') {
    if (raw.index === 'default') {
      const exists = (await trx('wp_player_agents').where({ steamid: steamId }).first()) as
        { agent_ct: string | null; agent_t: string | null } | undefined;
      if (!exists) return;

      const issetPhp = (v: string | null | undefined): boolean =>
        v !== null && v !== undefined && v !== '';

      /* Paridade literal com PHP legacy (prioridade booleana inclusa): apaga quando
       * (team==2 && agent_ct não “isset”) OU (team==3 && agent_t não “isset”). */
      if ((team === 2 && !issetPhp(exists.agent_ct)) || (team === 3 && !issetPhp(exists.agent_t))) {
        await trx('wp_player_agents').where({ steamid: steamId }).delete();
      } else if (team === 2) {
        await trx('wp_player_agents').where({ steamid: steamId }).update({ agent_t: null });
      } else {
        await trx('wp_player_agents').where({ steamid: steamId }).update({ agent_ct: null });
      }
      return;
    }

    if (typeof raw.index !== 'string') {
      throw Object.assign(new Error('invalid_agent_model'), { code: 'BAD_REQUEST' });
    }
    const agentId = raw.index;

    const rowExists = await trx('wp_player_agents').where({ steamid: steamId }).first();
    if (rowExists) {
      if (team === 2) {
        await trx('wp_player_agents').where({ steamid: steamId }).update({ agent_t: agentId });
      } else {
        await trx('wp_player_agents').where({ steamid: steamId }).update({ agent_ct: agentId });
      }
    } else if (team === 2) {
      await trx('wp_player_agents').insert({ steamid: steamId, agent_t: agentId });
    } else {
      await trx('wp_player_agents').insert({ steamid: steamId, agent_ct: agentId });
    }
    return;
  }

  if (type === 'mvp') {
    const musicIndex =
      typeof raw.index === 'number' ? raw.index : Number.parseInt(String(raw.index), 10);
    if (!Number.isFinite(musicIndex)) {
      throw Object.assign(new Error('invalid_music_index'), { code: 'BAD_REQUEST' });
    }
    const musicRow = await trx('wp_player_music')
      .where({ steamid: steamId, weapon_team: team })
      .first();
    if (musicRow) {
      await trx('wp_player_music')
        .where({ steamid: steamId, weapon_team: team })
        .update({ music_id: musicIndex });
    } else {
      await trx('wp_player_music').insert({
        steamid: steamId,
        weapon_team: team,
        music_id: musicIndex,
      });
    }
    return;
  }

  if (type === 'knifes') {
    const knifeLabel = raw.knifeName;
    if (!knifeLabel) {
      throw Object.assign(new Error('knife_name_required'), { code: 'BAD_REQUEST' });
    }
    rejectAddons(raw);
    await upsertKnife(trx, steamId, team, knifeLabel);
    await upsertSkinRowLegacy(trx, steamId, team, raw, true);
    return;
  }

  // Skin de faca sem o modelo em wp_player_knife fica com a faca padrão no jogo.
  const knifeName =
    raw.knifeName ??
    (typeof raw.index === 'number' ? (await knifeNames()).get(raw.index) : undefined);
  if (knifeName) {
    rejectAddons(raw);
    await upsertKnife(trx, steamId, team, knifeName);
  }
  await upsertSkinRowLegacy(trx, steamId, team, raw, false);
}

async function upsertKnife(
  trx: Knex,
  steamId: string,
  team: WeaponTeam,
  knifeName: string,
): Promise<void> {
  const row = await trx('wp_player_knife').where({ steamid: steamId, weapon_team: team }).first();
  if (row) {
    await trx('wp_player_knife')
      .where({ steamid: steamId, weapon_team: team })
      .update({ knife: knifeName });
  } else {
    await trx('wp_player_knife').insert({ steamid: steamId, weapon_team: team, knife: knifeName });
  }
}

async function upsertSkinRowLegacy(
  trx: Knex,
  steamId: string,
  team: WeaponTeam,
  raw: SkinsLoadoutPatchBody,
  allowMissingPaintFromKnifeOnly: boolean,
): Promise<void> {
  const defindex = typeof raw.index === 'number' ? raw.index : Number.NaN;
  if (!Number.isFinite(defindex)) {
    throw Object.assign(new Error('invalid_weapon_defindex'), { code: 'BAD_REQUEST' });
  }

  let paintNum: number;
  try {
    if (raw.paint === undefined) {
      if (allowMissingPaintFromKnifeOnly) {
        paintNum = 0;
      } else {
        throw new Error('missing_paint');
      }
    } else {
      paintNum = toIntPaint(raw.paint);
    }
  } catch {
    throw Object.assign(new Error('invalid_paint'), { code: 'BAD_REQUEST' });
  }

  const addons = await addonColumns(raw);

  const existing = await trx('wp_player_skins')
    .where({ steamid: steamId, weapon_team: team, weapon_defindex: defindex })
    .first();

  if (existing) {
    await trx('wp_player_skins')
      .where({ steamid: steamId, weapon_team: team, weapon_defindex: defindex })
      .update({
        weapon_paint_id: paintNum,
        weapon_wear: wearOrDefault(raw.wear),
        weapon_seed: raw.seed ?? 0,
        weapon_nametag: raw.nametag ?? null,
        weapon_stattrak: raw.stattrak ?? 0,
        ...addons,
      });
  } else {
    await trx('wp_player_skins').insert({
      steamid: steamId,
      weapon_team: team,
      weapon_defindex: defindex,
      weapon_paint_id: paintNum,
      weapon_wear: wearOrDefault(raw.wear),
      weapon_seed: raw.seed ?? 0,
      weapon_nametag: raw.nametag ?? null,
      weapon_stattrak: raw.stattrak ?? 0,
      weapon_stattrak_count: 0,
      ...stickerColumns([]),
      weapon_keychain: DEFAULT_KEYCHAIN_SLOT,
      ...addons,
    });
  }
}

export type WeaponPaintsLoadoutDto = {
  /** Linhas como estão no banco, mais os stickers e o chaveiro já lidos dos campos `a;b;c`. */
  skins: Array<WpPlayerSkinRow & { stickers: StickerInput[]; keychain: { id: number } | null }>;
  knives: Array<{ steamid: string; weapon_team: number; knife: string }>;
  gloves: Array<{ steamid: string; weapon_team: number; weapon_defindex: number }>;
  agents: Array<{
    steamid: string;
    agent_ct: string | null;
    agent_t: string | null;
  }>;
  music: Array<{ steamid: string; weapon_team: number; music_id: number }>;
  pins: Array<{ steamid: string; weapon_team: number; id: number }>;
};

export async function getWeaponPaintsLoadout(
  trx: Knex,
  steamId: string,
): Promise<WeaponPaintsLoadoutDto> {
  const [skins, knives, gloves, agents, music, pins] = await Promise.all([
    trx<WpPlayerSkinRow>('wp_player_skins').where({ steamid: steamId }),
    trx('wp_player_knife').where({ steamid: steamId }),
    trx('wp_player_gloves').where({ steamid: steamId }),
    trx('wp_player_agents').where({ steamid: steamId }),
    trx('wp_player_music').where({ steamid: steamId }),
    trx('wp_player_pins').where({ steamid: steamId }),
  ]);
  return {
    skins: skins.map((r) => ({
      ...r,
      stickers: parseStickers(r),
      keychain: parseKeychain(r.weapon_keychain),
    })),
    knives,
    gloves,
    agents,
    music,
    pins,
  };
}

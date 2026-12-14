import type { Knex } from 'knex';
import type { SkinsLoadoutPatchBody } from '../skins/domain';
import {
  DEFAULT_KEYCHAIN_SLOT,
  defaultStickerTuple,
  resolveStickers,
  type SkinsItemType,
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

/** Espelha ramos de `update.php` no site ServerMix. */
export async function applySkinsLoadoutPatch(
  trx: Knex,
  steamId: string,
  raw: SkinsLoadoutPatchBody,
): Promise<void> {
  const type: SkinsItemType = raw.type ?? 'weapon';
  const team = raw.team as WeaponTeam;

  if (type === 'gloves') {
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
    await upsertKnife(trx, steamId, team, knifeLabel);
    await upsertSkinRowLegacy(trx, steamId, team, raw, true);
    return;
  }

  if (raw.knifeName) {
    await upsertKnife(trx, steamId, team, raw.knifeName);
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

  const stickersTuple = resolveStickers(raw.stickers);
  const keychain =
    raw.keychains && raw.keychains.length > 0 ? raw.keychains[0]! : DEFAULT_KEYCHAIN_SLOT;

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
        weapon_sticker_0: stickersTuple[0]!,
        weapon_sticker_1: stickersTuple[1]!,
        weapon_sticker_2: stickersTuple[2]!,
        weapon_sticker_3: stickersTuple[3]!,
        weapon_sticker_4: stickersTuple[4]!,
        weapon_keychain: keychain,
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
      weapon_sticker_0: stickersTuple[0]!,
      weapon_sticker_1: stickersTuple[1]!,
      weapon_sticker_2: stickersTuple[2]!,
      weapon_sticker_3: stickersTuple[3]!,
      weapon_sticker_4: stickersTuple[4]!,
      weapon_keychain: keychain,
    });
  }
}

export type WeaponPaintsLoadoutDto = {
  skins: WpPlayerSkinRow[];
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
  return { skins, knives, gloves, agents, music, pins };
}

export type SkinCatalogEntry = {
  weapon_defindex: number
  weapon_name: string
  paint: number | string
  image: string
  paint_name: string
  legacy_model?: boolean
}

export type GloveCatalogEntry = {
  weapon_defindex: number
  paint: number | string
  image: string
  paint_name: string
}

export type AgentCatalogEntry = {
  team: number
  image: string
  model: string
  agent_name: string
}

export type MusicCatalogEntry = {
  id: string
  name: string
  image: string
}

/** Linha de `stickers_en.json` e `keychains_en.json`. */
export type AddonCatalogEntry = {
  id: string
  name: string
  image: string
}

/** Sticker num dos 5 slots da arma (posição padrão do jogo); `wear` 0 = novo, 1 = raspado. */
export type StickerSlot = { slot: number; id: number; wear?: number }

export type WpPlayerSkinRow = {
  steamid: string
  weapon_team: number
  weapon_defindex: number
  weapon_paint_id: number
  weapon_wear: number
  weapon_seed: number
  weapon_nametag: string | null
  weapon_stattrak: number
  weapon_stattrak_count: number
  weapon_sticker_0: string
  weapon_sticker_1: string
  weapon_sticker_2: string
  weapon_sticker_3: string
  weapon_sticker_4: string
  weapon_keychain: string
  /** Lidos pela API dos campos `weapon_sticker_*` e `weapon_keychain`. */
  stickers: StickerSlot[]
  keychain: { id: number } | null
}

export type WeaponPaintsLoadout = {
  skins: WpPlayerSkinRow[]
  knives: Array<{ steamid: string; weapon_team: number; knife: string }>
  gloves: Array<{ steamid: string; weapon_team: number; weapon_defindex: number }>
  agents: Array<{ steamid: string; agent_ct: string | null; agent_t: string | null }>
  music: Array<{ steamid: string; weapon_team: number; music_id: number }>
  pins: Array<{ steamid: string; weapon_team: number; id: number }>
}

/** Corpo JSON aceite por `PATCH /api/skins/loadout`. */
export type SkinsLoadoutPatchPayload = {
  type?: 'weapon' | 'knifes' | 'gloves' | 'agents' | 'mvp'
  /** `'both'` grava nos dois lados; agentes só aceitam 2 ou 3. */
  team: 2 | 3 | 'both'
  /** defindex da arma/luva, modelo do agente (`tm_x/tm_x_var1`) ou `'default'`. */
  index: number | string
  paint?: number | string
  wear?: number
  seed?: number
  nametag?: string | boolean | null
  stattrak?: number
  /** Só armas. Ausente mantém os gravados; `[]` tira todos. */
  stickers?: StickerSlot[]
  /** Só armas. Ausente mantém; `null` tira. */
  keychain?: { id: number } | null
  knifeName?: string
}

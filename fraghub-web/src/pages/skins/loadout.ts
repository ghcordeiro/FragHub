import type {
  AddonCatalogEntry,
  AgentCatalogEntry,
  GloveCatalogEntry,
  MusicCatalogEntry,
  SkinCatalogEntry,
  SkinsLoadoutPatchPayload,
  StickerSlot,
  WeaponPaintsLoadout,
  WpPlayerSkinRow,
} from '@/types/skins'

/** Lado no WeaponPaints: 2 = TR, 3 = CT. */
export type Side = 2 | 3

export const SIDE_LABEL: Record<Side, string> = { 2: 'TR', 3: 'CT' }

export type WeaponGroup = { id: string; label: string; defs: number[] }

/** Armas que cada lado pode comprar, por categoria (defindex do WeaponPaints). */
export const WEAPON_GROUPS: Record<Side, WeaponGroup[]> = {
  2: [
    { id: 'start', label: 'Pistola inicial', defs: [4] },
    { id: 'pistols', label: 'Pistolas e Zeus', defs: [2, 36, 30, 1, 64, 63, 31] },
    { id: 'mid', label: 'SMGs e pesadas', defs: [17, 33, 23, 24, 19, 26, 35, 25, 29, 14, 28] },
    { id: 'rifles', label: 'Rifles', defs: [13, 7, 40, 39, 9, 11] },
  ],
  3: [
    { id: 'start', label: 'Pistola inicial', defs: [61, 32] },
    { id: 'pistols', label: 'Pistolas e Zeus', defs: [2, 36, 3, 63, 1, 64, 31] },
    { id: 'mid', label: 'SMGs e pesadas', defs: [34, 33, 23, 24, 19, 26, 35, 25, 27, 14, 28] },
    { id: 'rifles', label: 'Rifles', defs: [10, 16, 60, 40, 8, 9, 38] },
  ],
}

export type Catalog = {
  skins: SkinCatalogEntry[]
  gloves: GloveCatalogEntry[]
  agents: AgentCatalogEntry[]
  music: MusicCatalogEntry[]
}

export const paintKey = (def: number, paint: number | string) => `${def}:${Number(paint)}`

/** "AK-47  | Redline" -> ["AK-47", "Redline"]; tira o ★ das facas e luvas. */
export function splitName(paintName: string): [string, string] {
  const [item = '', skin = ''] = paintName.split('|')
  return [item.replace('★', '').trim(), skin.trim()]
}

export const isKnifeName = (name: string) =>
  name.startsWith('weapon_knife') || name === 'weapon_bayonet'

export type Slot = {
  def: number
  /** Nome da arma/faca/luva. */
  name: string
  /** Item a mostrar: a skin equipada ou a arma padrão (paint 0). */
  entry: { image: string; paint_name: string; paint: number | string } | null
  row: WpPlayerSkinRow | null
  /** true quando há skin (paint != 0) gravada para o lado. */
  custom: boolean
}

function skinRow(loadout: WeaponPaintsLoadout, side: Side, def: number) {
  return loadout.skins.find((r) => r.weapon_team === side && r.weapon_defindex === def) ?? null
}

export function weaponSlot(
  catalog: Catalog,
  loadout: WeaponPaintsLoadout,
  side: Side,
  def: number
): Slot {
  const forDef = catalog.skins.filter((s) => s.weapon_defindex === def)
  const base = forDef.find((s) => Number(s.paint) === 0) ?? forDef[0] ?? null
  const row = skinRow(loadout, side, def)
  const equipped = row
    ? forDef.find((s) => paintKey(def, s.paint) === paintKey(def, row.weapon_paint_id))
    : undefined
  return {
    def,
    name: base ? splitName(base.paint_name)[0] : `Arma ${def}`,
    entry: equipped ?? base,
    row,
    custom: !!row && row.weapon_paint_id !== 0,
  }
}

/** Faca do lado: modelo em wp_player_knife + skin daquele defindex em wp_player_skins. */
export function knifeSlot(catalog: Catalog, loadout: WeaponPaintsLoadout, side: Side): Slot | null {
  const knife = loadout.knives.find((k) => k.weapon_team === side)
  const def = knife && catalog.skins.find((s) => s.weapon_name === knife.knife)?.weapon_defindex
  if (def == null) return null
  const slot = weaponSlot(catalog, loadout, side, def)
  return { ...slot, custom: true }
}

export function gloveSlot(catalog: Catalog, loadout: WeaponPaintsLoadout, side: Side): Slot | null {
  const g = loadout.gloves.find((x) => x.weapon_team === side)
  if (!g) return null
  const row = skinRow(loadout, side, g.weapon_defindex)
  const forDef = catalog.gloves.filter((x) => x.weapon_defindex === g.weapon_defindex)
  const entry =
    (row && forDef.find((x) => Number(x.paint) === row.weapon_paint_id)) ?? forDef[0] ?? null
  return {
    def: g.weapon_defindex,
    name: entry ? splitName(entry.paint_name)[0] : 'Luvas',
    entry,
    row,
    custom: true,
  }
}

export function agentFor(catalog: Catalog, loadout: WeaponPaintsLoadout, side: Side) {
  const a = loadout.agents[0]
  const model = side === 2 ? a?.agent_t : a?.agent_ct
  return (model && catalog.agents.find((x) => x.model === model && x.team === side)) || null
}

export function musicFor(catalog: Catalog, loadout: WeaponPaintsLoadout, side: Side) {
  const m = loadout.music.find((x) => x.weapon_team === side)
  return (m && catalog.music.find((x) => Number(x.id) === m.music_id)) || null
}

/** "Music Kit | Daniel Sadowski, Crimson Assault" -> "Daniel Sadowski, Crimson Assault". */
export const musicName = (name: string) => splitName(name)[1] || name

/** Modelos de faca do catálogo (defindex -> nome), na ordem do catálogo. */
export function knifeModels(skins: SkinCatalogEntry[]): Array<[number, string]> {
  const m = new Map<number, string>()
  for (const s of skins) {
    if (isKnifeName(s.weapon_name) && !m.has(s.weapon_defindex)) {
      m.set(s.weapon_defindex, splitName(s.paint_name)[0])
    }
  }
  return [...m]
}

export function gloveModels(gloves: GloveCatalogEntry[]): Array<[number, string]> {
  const m = new Map<number, string>()
  for (const g of gloves) {
    if (g.weapon_defindex !== 0 && !m.has(g.weapon_defindex)) {
      m.set(g.weapon_defindex, splitName(g.paint_name)[0] || `Modelo ${g.weapon_defindex}`)
    }
  }
  return [...m]
}

export type PickerKind = 'weapon' | 'knife' | 'gloves' | 'agent' | 'music'

export type Finish = {
  wear: number
  seed: number
  nametag: string
  stattrak: boolean
  /** Só armas (faca e luvas não têm sticker nem chaveiro). */
  stickers: StickerSlot[]
  keychain: number | null
}

export const DEFAULT_FINISH: Finish = {
  wear: 0.000001,
  seed: 0,
  nametag: '',
  stattrak: false,
  stickers: [],
  keychain: null,
}

/** Catálogos de stickers e chaveiros, carregados à parte (o de stickers tem ~12 mil itens). */
export type Addons = { stickers: AddonCatalogEntry[]; keychains: AddonCatalogEntry[] }

/** Até `limit` itens cujo nome contém a busca; sem busca, os primeiros do catálogo. */
export function searchAddons(list: AddonCatalogEntry[], query: string, limit = 48) {
  const q = query.trim().toLowerCase()
  const out: AddonCatalogEntry[] = []
  for (const a of list) {
    if (out.length >= limit) break
    if (!q || a.name.toLowerCase().includes(q)) out.push(a)
  }
  return out
}

/** Põe (ou troca) o sticker do slot, mantendo a lista em ordem de slot. */
export const putSticker = (stickers: StickerSlot[], next: StickerSlot): StickerSlot[] =>
  [...stickers.filter((s) => s.slot !== next.slot), next].sort((a, b) => a.slot - b.slot)

/**
 * Corpo do PATCH /skins/loadout para a escolha do seletor.
 * `target` 'both' grava TR e CT de uma vez (a API repete nos dois lados); agente é sempre por lado.
 */
export function buildPatch(
  kind: PickerKind,
  target: Side | 'both',
  side: Side,
  choice: { def: number; paint: number | string } | { model: string } | { musicId: string },
  finish: Finish = DEFAULT_FINISH
): SkinsLoadoutPatchPayload {
  if ('model' in choice) return { type: 'agents', team: side, index: choice.model }
  if ('musicId' in choice) return { type: 'mvp', team: target, index: Number(choice.musicId) }
  const base = {
    team: target,
    index: choice.def,
    paint: Number(choice.paint),
    wear: finish.wear,
    seed: finish.seed,
  }
  if (kind === 'gloves') return { type: 'gloves', ...base }
  const nametag = finish.nametag.trim()
  // Faca vai como 'weapon': a API grava o modelo em wp_player_knife pelo defindex.
  const weapon = {
    type: 'weapon' as const,
    ...base,
    stattrak: finish.stattrak ? 1 : 0,
    nametag: nametag === '' ? undefined : nametag,
  }
  if (kind !== 'weapon') return weapon
  return {
    ...weapon,
    stickers: finish.stickers,
    keychain: finish.keychain ? { id: finish.keychain } : null,
  }
}

export function finishFromRow(row: WpPlayerSkinRow | null): Finish {
  if (!row) return DEFAULT_FINISH
  return {
    wear: Number(row.weapon_wear) || DEFAULT_FINISH.wear,
    seed: Number(row.weapon_seed) || 0,
    nametag: row.weapon_nametag ?? '',
    stattrak: row.weapon_stattrak === 1,
    stickers: row.stickers,
    keychain: row.keychain?.id ?? null,
  }
}

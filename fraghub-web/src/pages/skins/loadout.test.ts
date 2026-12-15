import { describe, expect, it } from 'vitest'
import type { WeaponPaintsLoadout, WpPlayerSkinRow } from '@/types/skins'
import {
  agentFor,
  buildPatch,
  DEFAULT_FINISH,
  finishFromRow,
  gloveSlot,
  knifeModels,
  knifeSlot,
  musicName,
  putSticker,
  searchAddons,
  WEAPON_GROUPS,
  weaponSlot,
  type Catalog,
} from './loadout'

const skin = (weapon_defindex: number, weapon_name: string, paint: number, paint_name: string) => ({
  weapon_defindex,
  weapon_name,
  paint,
  paint_name,
  image: `${weapon_name}-${paint}.png`,
})

const catalog: Catalog = {
  skins: [
    skin(7, 'weapon_ak47', 0, 'AK-47  | Default'),
    skin(7, 'weapon_ak47', 180, 'AK-47 | Fire Serpent'),
    skin(507, 'weapon_knife_karambit', 0, '★ Karambit  | Default'),
    skin(507, 'weapon_knife_karambit', 568, '★ Karambit | Gamma Doppler'),
    skin(515, 'weapon_knife_butterfly', 0, '★ Butterfly Knife  | Default'),
  ],
  gloves: [
    { weapon_defindex: 0, paint: 0, image: '', paint_name: 'Gloves | Default' },
    {
      weapon_defindex: 5032,
      paint: '10010',
      image: 'g.png',
      paint_name: '★ Hand Wraps | Spruce DDPAT',
    },
  ],
  agents: [
    { team: 2, model: 'tm_a/tm_a_v1', image: 't.png', agent_name: 'Ana | Grupo T' },
    { team: 3, model: 'ctm_b/ctm_b_v1', image: 'ct.png', agent_name: 'Bia | Grupo CT' },
  ],
  music: [{ id: '3', name: 'Music Kit | Daniel Sadowski, Crimson Assault', image: '' }],
}

const row = (team: number, def: number, paint: number): WpPlayerSkinRow => ({
  steamid: 's',
  weapon_team: team,
  weapon_defindex: def,
  weapon_paint_id: paint,
  weapon_wear: 0.2,
  weapon_seed: 7,
  weapon_nametag: 'meu',
  weapon_stattrak: 1,
  weapon_stattrak_count: 0,
  weapon_sticker_0: '',
  weapon_sticker_1: '',
  weapon_sticker_2: '',
  weapon_sticker_3: '',
  weapon_sticker_4: '',
  weapon_keychain: '',
  stickers: [],
  keychain: null,
})

const empty: WeaponPaintsLoadout = {
  skins: [],
  knives: [],
  gloves: [],
  agents: [],
  music: [],
  pins: [],
}

describe('loadout por slot', () => {
  it('slot sem skin mostra a arma padrão', () => {
    const s = weaponSlot(catalog, empty, 2, 7)
    expect(s).toMatchObject({ name: 'AK-47', custom: false, row: null })
    expect(s.entry?.paint).toBe(0)
  })

  it('slot com skin usa a skin do lado certo', () => {
    const lo = { ...empty, skins: [row(2, 7, 180)] }
    expect(weaponSlot(catalog, lo, 2, 7)).toMatchObject({ custom: true })
    expect(weaponSlot(catalog, lo, 2, 7).entry?.paint_name).toContain('Fire Serpent')
    expect(weaponSlot(catalog, lo, 3, 7).custom).toBe(false)
  })

  it('faca junta o modelo de wp_player_knife com a skin do defindex', () => {
    const lo = {
      ...empty,
      knives: [{ steamid: 's', weapon_team: 3, knife: 'weapon_knife_karambit' }],
      skins: [row(3, 507, 568)],
    }
    const k = knifeSlot(catalog, lo, 3)
    expect(k).toMatchObject({ def: 507, name: 'Karambit' })
    expect(k?.entry?.paint_name).toContain('Gamma Doppler')
    expect(knifeSlot(catalog, lo, 2)).toBeNull()
  })

  it('luva acha a pintura do catálogo pelo paint string', () => {
    const lo = {
      ...empty,
      gloves: [{ steamid: 's', weapon_team: 2, weapon_defindex: 5032 }],
      skins: [row(2, 5032, 10010)],
    }
    expect(gloveSlot(catalog, lo, 2)).toMatchObject({ name: 'Hand Wraps' })
  })

  it('agente vem da coluna do lado', () => {
    const lo = { ...empty, agents: [{ steamid: 's', agent_t: 'tm_a/tm_a_v1', agent_ct: null }] }
    expect(agentFor(catalog, lo, 2)?.agent_name).toBe('Ana | Grupo T')
    expect(agentFor(catalog, lo, 3)).toBeNull()
  })

  it('modelos de faca e nome da música', () => {
    expect(knifeModels(catalog.skins)).toEqual([
      [507, 'Karambit'],
      [515, 'Butterfly Knife'],
    ])
    expect(musicName(catalog.music[0]!.name)).toBe('Daniel Sadowski, Crimson Assault')
  })

  it('cada lado tem só armas que ele compra', () => {
    const t = WEAPON_GROUPS[2].flatMap((g) => g.defs)
    const ct = WEAPON_GROUPS[3].flatMap((g) => g.defs)
    expect(t).toContain(7)
    expect(t).not.toContain(16)
    expect(ct).toContain(16)
    expect(ct).not.toContain(7)
  })
})

describe('buildPatch', () => {
  const finish = {
    ...DEFAULT_FINISH,
    wear: 0.15,
    seed: 42,
    nametag: '  ',
    stattrak: true,
    stickers: [{ slot: 2, id: 9, wear: 0.5 }],
    keychain: 12,
  }

  it('arma nos dois lados manda team both, stickers e chaveiro', () => {
    expect(buildPatch('weapon', 'both', 3, { def: 7, paint: 180 }, finish)).toEqual({
      type: 'weapon',
      team: 'both',
      index: 7,
      paint: 180,
      wear: 0.15,
      seed: 42,
      stattrak: 1,
      nametag: undefined,
      stickers: [{ slot: 2, id: 9, wear: 0.5 }],
      keychain: { id: 12 },
    })
  })

  it('arma sem chaveiro manda null (tira o gravado)', () => {
    const p = buildPatch('weapon', 2, 2, { def: 7, paint: 0 })
    expect(p).toMatchObject({ stickers: [], keychain: null })
  })

  it('faca nunca manda stickers nem chaveiro', () => {
    const p = buildPatch('knife', 2, 2, { def: 507, paint: 568 }, finish)
    expect(p).not.toHaveProperty('stickers')
    expect(p).not.toHaveProperty('keychain')
  })

  it('faca vai como weapon com o defindex do modelo', () => {
    expect(buildPatch('knife', 2, 2, { def: 507, paint: '568' })).toMatchObject({
      type: 'weapon',
      team: 2,
      index: 507,
      paint: 568,
    })
  })

  it('luva não manda nametag nem StatTrak', () => {
    const p = buildPatch('gloves', 'both', 3, { def: 5032, paint: '10010' }, finish)
    expect(p).toEqual({
      type: 'gloves',
      team: 'both',
      index: 5032,
      paint: 10010,
      wear: 0.15,
      seed: 42,
    })
  })

  it('agente ignora both e grava só o lado atual', () => {
    expect(buildPatch('agent', 'both', 3, { model: 'ctm_b/ctm_b_v1' })).toEqual({
      type: 'agents',
      team: 3,
      index: 'ctm_b/ctm_b_v1',
    })
  })

  it('música aceita both', () => {
    expect(buildPatch('music', 'both', 2, { musicId: '3' })).toEqual({
      type: 'mvp',
      team: 'both',
      index: 3,
    })
  })
})

describe('stickers e chaveiro', () => {
  const list = [
    { id: '1', name: 'Sticker | Shooter', image: '1.png' },
    { id: '2', name: 'Sticker | Shooter (Foil)', image: '2.png' },
    { id: '3', name: 'Sticker | Crown (Foil)', image: '3.png' },
  ]

  it('busca por nome sem diferenciar maiúsculas e corta no limite', () => {
    expect(searchAddons(list, 'foil').map((a) => a.id)).toEqual(['2', '3'])
    expect(searchAddons(list, '', 2).map((a) => a.id)).toEqual(['1', '2'])
    expect(searchAddons(list, 'nada')).toEqual([])
  })

  it('putSticker troca o slot e mantém a ordem', () => {
    const a = putSticker([], { slot: 3, id: 1 })
    const b = putSticker(a, { slot: 0, id: 2 })
    expect(putSticker(b, { slot: 3, id: 5, wear: 0.2 })).toEqual([
      { slot: 0, id: 2 },
      { slot: 3, id: 5, wear: 0.2 },
    ])
  })

  it('finishFromRow traz os stickers e o chaveiro gravados', () => {
    const r = { ...row(2, 7, 180), stickers: [{ slot: 1, id: 4, wear: 0 }], keychain: { id: 12 } }
    expect(finishFromRow(r)).toMatchObject({
      stickers: [{ slot: 1, id: 4, wear: 0 }],
      keychain: 12,
    })
  })
})

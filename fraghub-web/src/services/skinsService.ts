import { httpClient } from './http'
import type {
  AgentCatalogEntry,
  GloveCatalogEntry,
  MusicCatalogEntry,
  SkinCatalogEntry,
  SkinsLoadoutPatchPayload,
  WeaponPaintsLoadout,
} from '@/types/skins'

export const skinsService = {
  listCatalogFiles(): Promise<{ files: string[] }> {
    return httpClient.get('/skins/catalog/index')
  },

  getCatalogFile<T>(filename: string): Promise<T> {
    return httpClient.get<T>(`/skins/catalog/${encodeURIComponent(filename)}`)
  },

  getSkinsEn(): Promise<SkinCatalogEntry[]> {
    return skinsService.getCatalogFile<SkinCatalogEntry[]>('skins_en.json')
  },

  getGlovesEn(): Promise<GloveCatalogEntry[]> {
    return skinsService.getCatalogFile<GloveCatalogEntry[]>('gloves_en.json')
  },

  getAgentsEn(): Promise<AgentCatalogEntry[]> {
    return skinsService.getCatalogFile<AgentCatalogEntry[]>('agents_en.json')
  },

  getMusicEn(): Promise<MusicCatalogEntry[]> {
    return skinsService.getCatalogFile<MusicCatalogEntry[]>('music_en.json')
  },

  getLoadout(): Promise<WeaponPaintsLoadout> {
    return httpClient.get<WeaponPaintsLoadout>('/skins/loadout')
  },

  patchLoadout(body: SkinsLoadoutPatchPayload): Promise<WeaponPaintsLoadout> {
    return httpClient.patch<WeaponPaintsLoadout>('/skins/loadout', body)
  },
}

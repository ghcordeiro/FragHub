import { httpClient } from './http'
import type { LevelInfo, Player, PlayerMatchLine, PlayerStats } from '@/types/player'

interface PlayerProfileApi {
  id: number
  displayName: string
  level: number
  levelInfo?: LevelInfo
  eloRating: number
  steamId: string | null
  avatarUrl?: string | null
  teamspeakUids?: string[]
  role?: string
  createdAt?: string
  stats?: {
    wins: number
    losses: number
    draws?: number
    kills?: number
    deaths?: number
    assists?: number
    kdr: number
    matchesPlayed: number
    hsPercent?: number
  }
}

interface PlayerMatchesApiResponse {
  data: PlayerMatchLine[]
  meta: { total: number; page: number; limit: number; totalPages: number }
}

function mapProfileApiToPlayer(p: PlayerProfileApi): Player {
  const wins = p.stats?.wins ?? 0
  const losses = p.stats?.losses ?? 0
  const played = p.stats?.matchesPlayed ?? wins + losses
  return {
    id: String(p.id),
    name: p.displayName,
    steamId: p.steamId,
    avatarUrl: p.avatarUrl ?? null,
    teamspeakUids: p.teamspeakUids ?? [],
    level: p.level,
    levelInfo: p.levelInfo,
    elo: p.eloRating,
    totalMatches: played,
    wins,
    winPercentage: played > 0 ? Math.round((wins / played) * 1000) / 10 : 0,
    kdRatio: p.stats?.kdr ?? 0,
    hsPercentage: p.stats?.hsPercent ?? 0,
  }
}

export interface EloHistoryEntry {
  matchId: number
  eloAfter: number
  change: number
  result: 'win' | 'loss'
  timestamp: string
  map?: string | null
  /** Parte do time e ajuste pelo desempenho; null em linhas antigas. */
  base?: number | null
  performance?: number | null
}

export const playerService = {
  async getPlayer(id: string): Promise<Player> {
    const raw = await httpClient.get<PlayerProfileApi>(`/players/${id}`)
    return mapProfileApiToPlayer(raw)
  },

  async getCurrentPlayer(): Promise<Player> {
    const raw = await httpClient.get<PlayerProfileApi>('/players/me')
    return mapProfileApiToPlayer(raw)
  },

  async updatePlayerName(name: string): Promise<Player> {
    const raw = await httpClient.patch<PlayerProfileApi>('/players/me', { displayName: name })
    return mapProfileApiToPlayer(raw)
  },

  /** UIDs das identidades do TeamSpeak (um por computador); [] desvincula. */
  async updateTeamspeakUids(uids: string[]): Promise<string[]> {
    const raw = await httpClient.patch<PlayerProfileApi>('/players/me', { teamspeakUids: uids })
    return raw.teamspeakUids ?? []
  },

  /** Busca de novo nome e foto do perfil Steam vinculado. */
  async syncSteamProfile(): Promise<{ displayName: string; avatarUrl: string | null }> {
    return httpClient.post<{ displayName: string; avatarUrl: string | null }>(
      '/players/me/steam-sync',
      {},
    )
  },

  async getPlayerStats(playerId: string): Promise<PlayerStats> {
    return httpClient.get<PlayerStats>(`/players/${playerId}/stats`)
  },

  async getEloHistory(playerId: string): Promise<EloHistoryEntry[]> {
    const response = await httpClient.get<{ history: EloHistoryEntry[] }>(
      `/players/${playerId}/elo-history`,
    )
    return response.history ?? []
  },

  async getPlayerMatches(
    playerId: string,
    page: number = 1,
    limit: number = 10,
  ): Promise<{ data: PlayerMatchLine[]; totalPages: number; total: number }> {
    const response = await httpClient.get<PlayerMatchesApiResponse>(
      `/players/${playerId}/matches?page=${page}&limit=${limit}`,
    )
    return {
      data: response.data,
      totalPages: response.meta.totalPages,
      total: response.meta.total,
    }
  },
}

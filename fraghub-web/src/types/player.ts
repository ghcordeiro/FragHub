export interface Player {
  id: string
  name: string
  email?: string
  steamId?: string | null
  /** UIDs do TeamSpeak, um por computador. */
  teamspeakUids?: string[]
  avatarUrl?: string | null
  level: number
  /** Faixa e degraus do nível (perfil); o ranking não manda. */
  levelInfo?: LevelInfo
  elo: number
  totalMatches: number
  wins: number
  winPercentage: number
  kdRatio: number
  hsPercentage: number
}

export type MatchResult = 'win' | 'loss' | 'draw'

/** GET /players/:id/stats. null = sem dado (partida gravada antes de o portal guardar o campo). */
export interface PlayerStats {
  matchesPlayed: number
  wins: number
  losses: number
  draws: number
  winRate: number
  kills: number
  deaths: number
  assists: number
  headshots: number
  mvps: number
  rounds: number
  kdr: number
  kpr: number
  hsPercent: number
  adr: number | null
  rating: number | null
  streak: { result: MatchResult; count: number } | null
  form: MatchResult[]
  multiKills: { k2: number | null; k3: number | null; k4: number | null; k5: number | null }
  clutches: { v1: number | null; v2: number | null }
  utilityDamage: number | null
  enemiesFlashed: number | null
  maps: Array<{
    map: string
    matches: number
    wins: number
    winRate: number
    kdr: number
    adr: number | null
    rating: number | null
  }>
}

/** Item de GET /players/:id/matches. */
export interface PlayerMatchLine {
  matchId: number
  map: string
  playedAt: string | null
  result: MatchResult
  score: { own: number; opp: number }
  rounds: number
  kills: number
  deaths: number
  assists: number
  mvps: number
  kdr: number
  hsPercent: number
  adr: number | null
  rating: number | null
  eloChange: number | null
}

export interface LevelInfo {
  level: number
  tier: string
  min: number
  next: number | null
}

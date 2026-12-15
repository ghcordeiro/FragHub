export interface Match {
  id: number
  game: 'cs2' | 'csgo'
  map: string
  team1Score: number
  team2Score: number
  winner: 'team1' | 'team2' | 'draw'
  durationSeconds: number | null
  playedAt: string
  playerCount: number
}

export interface MatchPlayer {
  steamId: string | null
  userId: string | null
  displayName: string | null
  avatarUrl: string | null
  team: 'team1' | 'team2' | null
  kills: number
  deaths: number
  assists: number
  headshots: number
  mvps: number
  score: number
  kdr: number
  plusMinus: number
  hsPercent: number
  adr: number | null
  rating: number | null
  utilityDamage: number | null
  enemiesFlashed: number | null
  multiKills: { k2: number | null; k3: number | null; k4: number | null; k5: number | null }
  clutches: { v1: number | null; v2: number | null }
  eloChange: number | null
  eloAfter: number | null
}

export interface MatchDetail {
  id: number
  game: string
  map: string
  team1Score: number
  team2Score: number
  winner: 'team1' | 'team2' | 'draw'
  durationSeconds: number | null
  playedAt: string
  rounds: number
  /** Vencedor de cada rodada; null em partidas antigas. */
  roundHistory: Array<'team1' | 'team2'> | null
  players: MatchPlayer[]
}

import { httpClient } from './http'

export interface GameNightStatus {
  estado: 'desligado' | 'ligando' | 'online' | 'desligando' | string
  jogadores: number
  maxJogadores: number | null
  mapa: string | null
  /** "connect ip:porta" e, para quem está logado, "; password X". */
  connect: string
  ligadoPor: string | null
  ligadoEm: string | null
  usoHojeMin: number
  tetoMin: number
  podeControlar: boolean
}

export const gameNightService = {
  status: () => httpClient.get<GameNightStatus>('/game-night/status'),
  ligar: () => httpClient.post<GameNightStatus>('/game-night/ligar'),
  desligar: () => httpClient.post<GameNightStatus>('/game-night/desligar'),
}

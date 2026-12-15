import { render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { EloChart } from '@/components/EloChart'
import { LevelBadge } from '@/components/LevelBadge'
import { tierOf } from '@/components/levels'
import { fmt, mapName, plural, signed } from '@/components/stats'
import { MatchDetailPage } from '@/pages/MatchDetailPage'
import { PublicProfilePage } from '@/pages/PublicProfilePage'
import { leaderboardService } from '@/services/leaderboardService'
import { httpClient } from '@/services/http'
import { matchService } from '@/services/matchService'
import { playerService } from '@/services/playerService'
import type { MatchDetail, MatchPlayer } from '@/types/match'
import type { Player, PlayerStats } from '@/types/player'

vi.mock('@/services/playerService', () => ({
  playerService: {
    getPlayer: vi.fn(),
    getPlayerStats: vi.fn(),
    getEloHistory: vi.fn(),
    getPlayerMatches: vi.fn(),
  },
}))
vi.mock('@/services/matchService', () => ({ matchService: { getMatch: vi.fn() } }))

const ps = vi.mocked(playerService)
const getMatch = vi.mocked(matchService.getMatch)

const player: Player = {
  id: '3',
  name: 'zeus99',
  level: 9,
  levelInfo: { level: 9, tier: 'Comandante', min: 1300, next: 1450 },
  elo: 1416,
  totalMatches: 0,
  wins: 0,
  winPercentage: 0,
  kdRatio: 0,
  hsPercentage: 0,
}

const empty: PlayerStats = {
  matchesPlayed: 0,
  wins: 0,
  losses: 0,
  draws: 0,
  winRate: 0,
  kills: 0,
  deaths: 0,
  assists: 0,
  headshots: 0,
  mvps: 0,
  rounds: 0,
  kdr: 0,
  kpr: 0,
  hsPercent: 0,
  adr: null,
  rating: null,
  streak: null,
  form: [],
  multiKills: { k2: null, k3: null, k4: null, k5: null },
  clutches: { v1: null, v2: null },
  utilityDamage: null,
  enemiesFlashed: null,
  maps: [],
}

const profileAt = () =>
  render(
    <MemoryRouter initialEntries={['/players/3']}>
      <Routes>
        <Route path="/players/:id" element={<PublicProfilePage />} />
      </Routes>
    </MemoryRouter>
  )

beforeEach(() => {
  vi.clearAllMocks()
  ps.getPlayer.mockResolvedValue(player)
  ps.getEloHistory.mockResolvedValue([])
  ps.getPlayerMatches.mockResolvedValue({ data: [], total: 0, totalPages: 1 })
})

describe('perfil público', () => {
  it('jogador sem partidas: cabeçalho com nível e o vazio, sem tabelas', async () => {
    ps.getPlayerStats.mockResolvedValue(empty)
    profileAt()
    expect(await screen.findByText('Nenhuma partida ainda')).toBeInTheDocument()
    expect(screen.getByText('Nível 9 · Comandante')).toBeInTheDocument()
    expect(screen.getByText('34 para o nível 10')).toBeInTheDocument()
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
  })

  it('erro nas estatísticas vira alerta, não vazio', async () => {
    ps.getPlayerStats.mockRejectedValue(new Error('500'))
    profileAt()
    expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível carregar as estatísticas')
    expect(screen.queryByText('Nenhuma partida ainda')).not.toBeInTheDocument()
  })

  it('jogador inexistente', async () => {
    ps.getPlayer.mockRejectedValue(new Error('404'))
    profileAt()
    expect(await screen.findByText('Jogador não encontrado')).toBeInTheDocument()
  })

  it('médias, sequência, partidas com link e "—" onde não há dado', async () => {
    ps.getPlayerStats.mockResolvedValue({
      ...empty,
      matchesPlayed: 2,
      wins: 2,
      winRate: 100,
      kdr: 1.5,
      rating: 1.18,
      rounds: 44,
      streak: { result: 'win', count: 2 },
      form: ['win', 'win'],
      maps: [{ map: 'de_dust2', matches: 2, wins: 2, winRate: 100, kdr: 1.5, adr: null, rating: 1.2 }],
    })
    ps.getPlayerMatches.mockResolvedValue({
      data: [
        {
          matchId: 1,
          map: 'de_dust2',
          playedAt: '2026-12-14T22:00:00Z',
          result: 'win',
          score: { own: 13, opp: 9 },
          rounds: 22,
          kills: 20,
          deaths: 14,
          assists: 3,
          mvps: 2,
          kdr: 1.43,
          hsPercent: 40,
          adr: null,
          rating: 1.21,
          eloChange: 17,
        },
      ],
      total: 1,
      totalPages: 1,
    })
    profileAt()
    expect(await screen.findByText('2 vitórias seguidas')).toBeInTheDocument()
    expect(screen.getByText('1,18')).toBeInTheDocument()
    const row = (await screen.findByRole('link', { name: 'Dust II' })).closest('tr')!
    expect(screen.getByRole('link', { name: 'Dust II' })).toHaveAttribute('href', '/matches/1')
    expect(within(row).getByText('13:9')).toBeInTheDocument()
    expect(within(row).getByText('—')).toBeInTheDocument() // ADR de partida antiga
    expect(within(row).getByText('+17')).toBeInTheDocument()
  })
})

const mp = (o: Partial<MatchPlayer>): MatchPlayer => ({
  steamId: '1',
  userId: '1',
  displayName: 'Ana',
  avatarUrl: null,
  team: 'team1',
  kills: 20,
  deaths: 10,
  assists: 2,
  headshots: 8,
  mvps: 3,
  score: 40,
  kdr: 2,
  plusMinus: 10,
  hsPercent: 40,
  adr: null,
  rating: 1.3,
  utilityDamage: null,
  enemiesFlashed: null,
  multiKills: { k2: null, k3: null, k4: null, k5: null },
  clutches: { v1: null, v2: null },
  eloChange: 18,
  eloAfter: 1018,
  ...o,
})

const match = (roundHistory: MatchDetail['roundHistory']): MatchDetail => ({
  id: 1,
  game: 'cs2',
  map: 'de_dust2',
  team1Score: 2,
  team2Score: 1,
  winner: 'team1',
  durationSeconds: null,
  playedAt: '2026-12-14T22:00:00Z',
  rounds: 3,
  roundHistory,
  players: [mp({}), mp({ steamId: '2', userId: null, displayName: 'Bia', team: 'team2', eloChange: -12 })],
})

const matchAt = () =>
  render(
    <MemoryRouter initialEntries={['/matches/1']}>
      <Routes>
        <Route path="/matches/:id" element={<MatchDetailPage />} />
      </Routes>
    </MemoryRouter>
  )

describe('partida', () => {
  it('placar por time, ELO por jogador e linha do tempo das rodadas', async () => {
    getMatch.mockResolvedValue(match(['team1', 'team2', 'team1']))
    matchAt()
    expect(await screen.findByRole('heading', { name: 'Dust II' })).toBeInTheDocument()
    expect(screen.getAllByRole('listitem')).toHaveLength(3)
    expect(screen.getByText('Rodada 2: Time 2')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Ana' })).toHaveAttribute('href', '/players/1')
    expect(screen.getByText('+18')).toBeInTheDocument()
    expect(screen.getByText('−12')).toBeInTheDocument()
    expect(screen.getByText('Vitória')).toBeInTheDocument()
  })

  it('partida antiga sem rodadas: avisa em vez de inventar', async () => {
    getMatch.mockResolvedValue(match(null))
    matchAt()
    expect(await screen.findByText(/Sequência de rodadas indisponível/)).toBeInTheDocument()
    expect(screen.queryAllByRole('listitem')).toHaveLength(0)
  })
})

describe('nível e formatação', () => {
  it('faixa por nível, duas por faixa', () => {
    expect(tierOf(1).name).toBe('Recruta')
    expect(tierOf(5).name).toBe('Combatente')
    expect(tierOf(10).name).toBe('Comandante')
    render(<LevelBadge level={7} />)
    expect(screen.getByRole('img', { name: 'Nível 7, Veterano' })).toHaveTextContent('7')
  })

  it('nomes de mapa, sinal e "—"', () => {
    expect(mapName('de_dust2')).toBe('Dust II')
    expect(mapName('de_ancient')).toBe('Ancient')
    expect(signed(5)).toBe('+5')
    expect(signed(-3)).toBe('−3')
    expect(signed(null)).toBe('—')
    expect(fmt(null, 1)).toBe('—')
    expect(fmt(88.44, 1)).toBe('88,4')
  })

  it('contagem no singular só para 1', () => {
    expect(plural(0, 'rodada', 'rodadas')).toBe('0 rodadas')
    expect(plural(1, 'rodada', 'rodadas')).toBe('1 rodada')
    expect(plural(1500, 'jogador', 'jogadores')).toBe('1.500 jogadores')
  })

  it('gráfico de ELO: "Última partida" com 1, "Últimas N partidas" com mais, aviso sem nenhuma', () => {
    const entry = (matchId: number, eloAfter: number, change: number) =>
      ({ matchId, eloAfter, change, result: change > 0 ? 'win' : 'loss', timestamp: '' }) as const
    const { rerender } = render(<EloChart data={[entry(1, 1016, 16)]} />)
    expect(screen.getByText('Última partida: de 1000 para 1016 (+16)')).toBeInTheDocument()
    rerender(<EloChart data={[entry(1, 1016, 16), entry(2, 1001, -15), entry(3, 1020, 19)]} />)
    expect(screen.getByText('Últimas 3 partidas: de 1000 para 1020 (+20)')).toBeInTheDocument()
    rerender(<EloChart data={[]} />)
    expect(screen.getByText(/O gráfico aparece depois da primeira partida/)).toBeInTheDocument()
  })

  it('ranking calcula win % pelas partidas jogadas', async () => {
    vi.spyOn(httpClient, 'get').mockResolvedValue({
      data: [
        {
          id: 1,
          displayName: 'Ana',
          level: 5,
          eloRating: 1018,
          steamId: null,
          stats: { wins: 1, losses: 0, matchesPlayed: 2, kdr: 1.4 },
        },
      ],
      meta: { total: 1, page: 1, limit: 25, totalPages: 1 },
    })
    const r = await leaderboardService.getLeaderboard()
    expect(r.players[0]).toMatchObject({ totalMatches: 2, winPercentage: 50, wins: 1 })
  })
})

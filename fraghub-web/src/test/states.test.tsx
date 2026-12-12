import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { LeaderboardPage } from '@/pages/LeaderboardPage'
import { MatchesPage } from '@/pages/MatchesPage'
import { leaderboardService } from '@/services/leaderboardService'
import { matchService } from '@/services/matchService'

vi.mock('@/hooks/useSession', () => ({
  useSession: () => ({ user: null, isAuthenticated: false, logout: vi.fn() }),
}))
vi.mock('@/services/leaderboardService', () => ({
  leaderboardService: { getLeaderboard: vi.fn() },
}))
vi.mock('@/services/matchService', () => ({ matchService: { getMatches: vi.fn() } }))
vi.mock('@/services/liveService', () => ({
  liveService: { getLive: vi.fn(() => new Promise(() => {})) },
}))

const getLeaderboard = vi.mocked(leaderboardService.getLeaderboard)
const getMatches = vi.mocked(matchService.getMatches)
const renderAt = (ui: React.ReactNode) => render(<MemoryRouter>{ui}</MemoryRouter>)

beforeEach(() => vi.clearAllMocks())

describe('LeaderboardPage', () => {
  it('mostra só o carregando enquanto a API não responde', () => {
    getLeaderboard.mockReturnValue(new Promise(() => {}))
    renderAt(<LeaderboardPage />)
    expect(screen.getByText('Carregando ranking…')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.queryByText(/Nenhum jogador/)).not.toBeInTheDocument()
  })

  it('mostra o erro sem a mensagem de vazio', async () => {
    getLeaderboard.mockRejectedValue(new Error('500'))
    renderAt(<LeaderboardPage />)
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Não foi possível carregar o ranking'
    )
    expect(screen.queryByText(/Nenhum jogador/)).not.toBeInTheDocument()
  })

  it('mostra o vazio sem erro', async () => {
    getLeaderboard.mockResolvedValue({ players: [], total: 0 } as never)
    renderAt(<LeaderboardPage />)
    expect(await screen.findByText('Nenhum jogador registrado ainda.')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})

describe('MatchesPage', () => {
  it('mostra só o carregando enquanto a API não responde', () => {
    getMatches.mockReturnValue(new Promise(() => {}))
    renderAt(<MatchesPage />)
    expect(screen.getByText('Carregando partidas…')).toBeInTheDocument()
    expect(screen.queryByText(/Nenhuma partida/)).not.toBeInTheDocument()
  })

  it('mostra o erro sem a mensagem de vazio', async () => {
    getMatches.mockRejectedValue(new Error('500'))
    renderAt(<MatchesPage />)
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Não foi possível carregar as partidas'
    )
    expect(screen.queryByText(/Nenhuma partida/)).not.toBeInTheDocument()
  })

  it('mostra o vazio sem erro', async () => {
    getMatches.mockResolvedValue({ matches: [], totalPages: 1 } as never)
    renderAt(<MatchesPage />)
    expect(await screen.findByText('Nenhuma partida encontrada.')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})

import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { GameNightPage } from '@/pages/GameNightPage'
import { gameNightService, type GameNightStatus } from '@/services/gameNightService'

vi.mock('@/services/gameNightService', () => ({
  gameNightService: { status: vi.fn(), ligar: vi.fn(), desligar: vi.fn() },
}))

const svc = vi.mocked(gameNightService)
const base: GameNightStatus = {
  estado: 'desligado',
  jogadores: 0,
  maxJogadores: null,
  mapa: null,
  connect: 'connect 1.2.3.4:27015',
  ligadoPor: null,
  ligadoEm: null,
  usoHojeMin: 0,
  tetoMin: 360,
  podeControlar: false,
}

beforeEach(() => vi.clearAllMocks())

describe('GameNightPage', () => {
  it('visitante vê o estado e o connect sem senha, sem botões', async () => {
    svc.status.mockResolvedValue(base)
    render(<GameNightPage />)
    expect(await screen.findByText('Desligado')).toBeInTheDocument()
    expect(screen.getByText('connect 1.2.3.4:27015')).toBeInTheDocument()
    expect(screen.getByText(/Entre na sua conta para ver a senha/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Ligar' })).not.toBeInTheDocument()
  })

  it('organizador liga e a página mostra "ligando"', async () => {
    svc.status.mockResolvedValue({ ...base, podeControlar: true, connect: 'connect 1.2.3.4:27015; password abc' })
    svc.ligar.mockResolvedValue({ ...base, estado: 'ligando', podeControlar: true, ligadoPor: 'portal:Gui' })
    render(<GameNightPage />)
    const ligar = await screen.findByRole('button', { name: 'Ligar' })
    expect(screen.getByRole('button', { name: 'Desligar' })).toBeDisabled()
    await userEvent.click(ligar)
    expect(svc.ligar).toHaveBeenCalledOnce()
    expect(await screen.findByText(/Ligando/)).toBeInTheDocument()
    expect(screen.getByText('Ligado por portal:Gui')).toBeInTheDocument()
  })

  it('online mostra jogadores e mapa; erro do serviço aparece', async () => {
    svc.status.mockResolvedValue({ ...base, estado: 'online', jogadores: 7, mapa: 'de_inferno', podeControlar: true })
    svc.desligar.mockRejectedValue({ error: 'Serviço de liga/desliga fora do ar', statusCode: 502 })
    render(<GameNightPage />)
    expect(await screen.findByText('Online · 7 jogando · de_inferno')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Desligar' }))
    expect(await screen.findByText('Serviço de liga/desliga fora do ar')).toBeInTheDocument()
  })
})

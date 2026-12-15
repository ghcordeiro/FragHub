import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AdminServers } from '@/pages/admin/Servers'
import { adminService, type AdminServer } from '@/services/adminService'

vi.mock('@/services/adminService', () => ({
  adminService: { getServers: vi.fn(), controlServer: vi.fn(), sendRcon: vi.fn() },
}))

const svc = vi.mocked(adminService)

const off: AdminServer = {
  id: 'cs2', name: 'CS2', status: 'offline', vm: 'STOPPED', players_connected: 0, uptime: null, remote: true,
  max_players: null, map: null,
}
const on: AdminServer = { ...off, status: 'online', vm: 'RUNNING', players_connected: 2, max_players: 12, map: 'de_mirage', uptime: '0h 12m' }

beforeEach(() => {
  vi.clearAllMocks()
})

describe('AdminServers (lab)', () => {
  it('desligado: só Ligar, sem coluna de uptime, console desabilitado com aviso', async () => {
    svc.getServers.mockResolvedValue({ data: [off] })
    render(<AdminServers />)
    expect(await screen.findByRole('button', { name: 'Ligar' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Desligar' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Reiniciar' })).not.toBeInTheDocument()
    expect(screen.queryByText('Uptime')).not.toBeInTheDocument()
    expect(screen.getByText('desligado')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'CS2' }))
    expect(screen.getByText(/Servidor desligado: ligue para usar o console/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Status' })).toBeDisabled()
    expect(screen.getByLabelText('Console livre')).toBeDisabled()
  })

  it('Ligar chama a API sem confirmação e mostra o estado novo', async () => {
    svc.getServers.mockResolvedValueOnce({ data: [off] }).mockResolvedValue({ data: [{ ...off, status: 'starting', vm: 'STARTING' }] })
    svc.controlServer.mockResolvedValue({ data: { server: { ...off, status: 'starting', vm: 'STARTING' } } })
    render(<AdminServers />)
    await userEvent.click(await screen.findByRole('button', { name: 'Ligar' }))
    expect(svc.controlServer).toHaveBeenCalledWith('cs2', 'start')
    expect(await screen.findByText('ligando')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Desligar' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Ligar' })).not.toBeInTheDocument()
  })

  it('Desligar e Reiniciar pedem confirmação no diálogo; Cancelar não chama a API', async () => {
    svc.getServers.mockResolvedValue({ data: [on] })
    svc.controlServer.mockResolvedValue({ data: {} })
    render(<AdminServers />)
    expect(await screen.findByText('Uptime')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Ligar' })).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Desligar' }))
    const dlg = screen.getByRole('dialog')
    expect(dlg).toHaveTextContent('Agora tem 2 jogando.')
    await userEvent.click(within(dlg).getByRole('button', { name: 'Cancelar' }))
    expect(svc.controlServer).not.toHaveBeenCalled()

    await userEvent.click(screen.getByRole('button', { name: 'Reiniciar' }))
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Reiniciar' }))
    expect(svc.controlServer).toHaveBeenCalledWith('cs2', 'restart')
  })

  it('erro da API aparece com a mensagem dela', async () => {
    svc.getServers.mockResolvedValue({ data: [off] })
    svc.controlServer.mockRejectedValue({ error: 'teto de 6 h ligado hoje já foi usado', statusCode: 429 })
    render(<AdminServers />)
    await userEvent.click(await screen.findByRole('button', { name: 'Ligar' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('teto de 6 h')
  })

  it('online: console manda o comando', async () => {
    svc.getServers.mockResolvedValue({ data: [on] })
    svc.sendRcon.mockResolvedValue({ data: { output: 'hostname: FragHub' } })
    render(<AdminServers />)
    await userEvent.click(await screen.findByRole('button', { name: 'CS2' }))
    await userEvent.click(screen.getByRole('button', { name: 'Status' }))
    expect(svc.sendRcon).toHaveBeenCalledWith('cs2', 'status')
    expect(await screen.findByText(/hostname: FragHub/)).toBeInTheDocument()
  })
})

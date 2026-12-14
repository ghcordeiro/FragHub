import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AdminPluginConfig } from '@/pages/admin/PluginConfig'
import { adminService } from '@/services/adminService'

vi.mock('@/services/adminService', () => ({
  adminService: { getPluginList: vi.fn(), getPluginConfig: vi.fn(), savePluginConfig: vi.fn() },
}))

const svc = vi.mocked(adminService)

beforeEach(() => {
  vi.clearAllMocks()
  svc.getPluginList.mockResolvedValue({ data: { plugins: ['cs2-simpleadmin'] } })
})

describe('AdminPluginConfig', () => {
  it('404 vira aviso em português e esconde o editor', async () => {
    svc.getPluginConfig.mockRejectedValue({ error: 'Config file not found', statusCode: 404 })
    render(<AdminPluginConfig />)
    await userEvent.selectOptions(await screen.findByLabelText('Plugin'), 'cs2-simpleadmin')
    expect(await screen.findByText(/não está disponível neste servidor/)).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Salvar' })).not.toBeInTheDocument()
  })

  it('outro erro mostra alerta genérico', async () => {
    svc.getPluginConfig.mockRejectedValue({ error: 'boom', statusCode: 500 })
    render(<AdminPluginConfig />)
    await userEvent.selectOptions(await screen.findByLabelText('Plugin'), 'cs2-simpleadmin')
    expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível carregar a configuração.')
  })

  it('409 diz para ligar o servidor e esconde o editor', async () => {
    svc.getPluginConfig.mockRejectedValue({ error: 'Ligue o servidor para editar', statusCode: 409, code: 'SERVER_OFF' })
    render(<AdminPluginConfig />)
    await userEvent.selectOptions(await screen.findByLabelText('Plugin'), 'cs2-simpleadmin')
    expect(await screen.findByText(/Ligue o servidor para editar/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Salvar' })).not.toBeInTheDocument()
  })

  it('mostra a nota do servidor e salva com a mensagem da API', async () => {
    svc.getPluginConfig.mockResolvedValue({ data: { content: '{}', note: 'DatabaseConfig não aparece' } })
    svc.savePluginConfig.mockResolvedValue({ data: { success: true, applied: true, message: 'Salvo e aplicado (x).' } })
    render(<AdminPluginConfig />)
    await userEvent.selectOptions(await screen.findByLabelText('Plugin'), 'cs2-simpleadmin')
    expect(await screen.findByText('DatabaseConfig não aparece')).toBeInTheDocument()
    await userEvent.type(screen.getByLabelText('cs2-simpleadmin'), ' ')
    await userEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    expect(await screen.findByText('Salvo e aplicado (x).')).toBeInTheDocument()
    expect(svc.savePluginConfig).toHaveBeenCalledWith('cs2', 'cs2-simpleadmin', '{} ')
  })
})

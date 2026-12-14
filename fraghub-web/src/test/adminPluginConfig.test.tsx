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
})

import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { SkinsPage } from '@/pages/SkinsPage'
import { skinsService } from '@/services/skinsService'
import { useSessionStore } from '@/store'

vi.mock('@/services/skinsService', () => ({
  skinsService: {
    getSkinsEn: vi.fn(),
    getGlovesEn: vi.fn(),
    getAgentsEn: vi.fn(),
    getMusicEn: vi.fn(),
    getLoadout: vi.fn(),
    patchLoadout: vi.fn(),
  },
}))

const svc = vi.mocked(skinsService)
const emptyLoadout = { skins: [], knives: [], gloves: [], agents: [], music: [], pins: [] }

beforeEach(() => {
  vi.clearAllMocks()
  useSessionStore.getState().setLoading(false)
  useSessionStore.getState().setSession('tok', {
    id: '1',
    email: 'a@x.com',
    name: 'Alice',
    role: 'player',
    steamId: '76561197960265728',
  })
  svc.getSkinsEn.mockResolvedValue([
    { weapon_defindex: 7, weapon_name: 'weapon_ak47', paint: 44, image: '', paint_name: 'AK-47 | Case Hardened' },
  ])
  svc.getGlovesEn.mockResolvedValue([])
  svc.getAgentsEn.mockResolvedValue([])
  svc.getMusicEn.mockResolvedValue([])
  svc.getLoadout.mockResolvedValue(emptyLoadout)
  svc.patchLoadout.mockResolvedValue(emptyLoadout)
})

const renderPage = () =>
  render(
    <MemoryRouter>
      <SkinsPage />
    </MemoryRouter>
  )

describe('SkinsPage', () => {
  it('salva a arma nos dois lados por padrão e pede !wp no jogo', async () => {
    renderPage()
    expect(await screen.findByText('AK-47 | Case Hardened')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Salvar arma' }))
    expect(svc.patchLoadout).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'weapon', team: 'both', index: 7, paint: 44 })
    )
    expect(await screen.findByText(/Arma atualizada.*!wp/)).toBeInTheDocument()
  })

  it('salva só no lado CT quando escolhido', async () => {
    renderPage()
    expect(await screen.findByText('AK-47 | Case Hardened')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'CT' }))
    await userEvent.click(screen.getByRole('button', { name: 'Salvar arma' }))
    expect(svc.patchLoadout).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'weapon', team: 3, index: 7, paint: 44 })
    )
  })

  it('avisa quando a Steam não está vinculada', async () => {
    svc.getLoadout.mockRejectedValue({ error: 'Steam', statusCode: 428, code: 'STEAM_REQUIRED' })
    renderPage()
    expect(await screen.findByRole('alert')).toHaveTextContent('vincular a sua conta Steam')
  })

  it('avisa quando as skins estão desligadas no servidor', async () => {
    svc.getSkinsEn.mockRejectedValue({ error: 'x', statusCode: 404, code: 'SKINS_DISABLED' })
    renderPage()
    expect(await screen.findByRole('alert')).toHaveTextContent('desligadas neste servidor')
  })
})

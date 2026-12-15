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
    getStickersEn: vi.fn(),
    getKeychainsEn: vi.fn(),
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
    {
      weapon_defindex: 1,
      weapon_name: 'weapon_deagle',
      paint: 0,
      image: '',
      paint_name: 'Desert Eagle  | Default',
    },
    {
      weapon_defindex: 1,
      weapon_name: 'weapon_deagle',
      paint: 37,
      image: '',
      paint_name: 'Desert Eagle | Blaze',
    },
    {
      weapon_defindex: 4,
      weapon_name: 'weapon_glock',
      paint: 0,
      image: '',
      paint_name: 'Glock-18  | Default',
    },
    {
      weapon_defindex: 61,
      weapon_name: 'weapon_usp_silencer',
      paint: 0,
      image: '',
      paint_name: 'USP-S  | Default',
    },
  ])
  svc.getGlovesEn.mockResolvedValue([])
  svc.getAgentsEn.mockResolvedValue([])
  svc.getMusicEn.mockResolvedValue([])
  svc.getStickersEn.mockResolvedValue([
    { id: '1', name: 'Sticker | Shooter', image: 's1.png' },
    { id: '76', name: 'Sticker | Crown (Foil)', image: 's76.png' },
  ])
  svc.getKeychainsEn.mockResolvedValue([{ id: '12', name: "Charm | Lil' Ava", image: 'k.png' }])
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
  it('abre o seletor pelo slot da arma e salva no lado atual (CT)', async () => {
    renderPage()
    await userEvent.click(await screen.findByRole('button', { name: /^Desert Eagle: Padrão/ }))
    await userEvent.click(screen.getByRole('button', { name: /Blaze/ }))
    await userEvent.click(screen.getByRole('button', { name: 'Salvar no CT' }))
    expect(svc.patchLoadout).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'weapon', team: 3, index: 1, paint: 37 })
    )
    expect(await screen.findByRole('status')).toHaveTextContent('digite !wp')
  })

  it('salva nos dois lados quando marcado', async () => {
    renderPage()
    await userEvent.click(await screen.findByRole('button', { name: /^Desert Eagle: Padrão/ }))
    await userEvent.click(screen.getByRole('button', { name: /Blaze/ }))
    await userEvent.click(screen.getByRole('checkbox', { name: 'Salvar também no lado TR' }))
    await userEvent.click(screen.getByRole('button', { name: 'Salvar nos dois lados' }))
    expect(svc.patchLoadout).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'weapon', team: 'both', index: 1, paint: 37 })
    )
  })

  it('põe sticker no slot e chaveiro e manda junto com a skin', async () => {
    renderPage()
    await userEvent.click(await screen.findByRole('button', { name: /^Desert Eagle: Padrão/ }))
    await userEvent.click(screen.getByRole('button', { name: /Blaze/ }))
    await userEvent.click(screen.getByText(/Stickers e chaveiro/))
    await userEvent.click(screen.getByRole('button', { name: 'Sticker 3: vazio' }))
    await userEvent.click(await screen.findByRole('button', { name: /Crown \(Foil\)/ }))
    await userEvent.click(screen.getByRole('button', { name: /^Chaveiro: vazio/ }))
    await userEvent.click(screen.getByRole('button', { name: /Lil' Ava/ }))
    await userEvent.click(screen.getByRole('button', { name: 'Salvar no CT' }))
    expect(svc.patchLoadout).toHaveBeenCalledWith(
      expect.objectContaining({
        index: 1,
        paint: 37,
        stickers: [{ slot: 2, id: 76, wear: 0 }],
        keychain: { id: 12 },
      })
    )
  })

  it('troca de lado mostra as armas do TR', async () => {
    renderPage()
    await userEvent.click(await screen.findByRole('radio', { name: 'TR' }))
    expect(screen.getByRole('button', { name: /^Glock-18: Padrão/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^USP-S/ })).not.toBeInTheDocument()
  })

  it('avisa quando a Steam não está vinculada', async () => {
    svc.getLoadout.mockRejectedValue({ error: 'Steam', statusCode: 428, code: 'STEAM_REQUIRED' })
    renderPage()
    expect(await screen.findByRole('alert')).toHaveTextContent('Vincule sua conta Steam')
  })

  it('avisa quando as skins estão desligadas no servidor', async () => {
    svc.getSkinsEn.mockRejectedValue({ error: 'x', statusCode: 404, code: 'SKINS_DISABLED' })
    renderPage()
    expect(await screen.findByRole('alert')).toHaveTextContent('desligadas neste servidor')
  })
})

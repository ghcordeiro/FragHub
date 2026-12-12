import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { NavBar } from '@/components/NavBar'

vi.mock('@/hooks/useSession', () => ({
  useSession: () => ({ user: null, isAuthenticated: false, logout: vi.fn() }),
}))

function setup() {
  const user = userEvent.setup()
  render(
    <MemoryRouter>
      <NavBar />
    </MemoryRouter>
  )
  const toggle = screen.getByRole('button', { name: 'Abrir menu' })
  const menu = document.getElementById('menu-mobile')!
  return { user, toggle, menu }
}

describe('NavBar: menu mobile', () => {
  it('começa fechado e ligado ao botão por aria-controls', () => {
    const { toggle, menu } = setup()
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(toggle).toHaveAttribute('aria-controls', 'menu-mobile')
    expect(menu).not.toBeVisible()
  })

  it('abre no clique e mostra login e registro', async () => {
    const { user, toggle, menu } = setup()
    await user.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(toggle).toHaveAccessibleName('Fechar menu')
    expect(menu).toBeVisible()
    expect(menu).toHaveTextContent('Login')
    expect(menu).toHaveTextContent('Registrar')
  })

  it('fecha com Escape', async () => {
    const { user, toggle, menu } = setup()
    await user.click(toggle)
    await user.keyboard('{Escape}')
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(menu).not.toBeVisible()
  })

  it('fecha ao navegar por um link do menu', async () => {
    const { user, toggle, menu } = setup()
    await user.click(toggle)
    const links = screen.getAllByRole('link', { name: 'Partidas' })
    await user.click(links[links.length - 1])
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(menu).not.toBeVisible()
  })
})

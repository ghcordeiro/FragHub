import { render, screen, within } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { AdminPlayers } from '@/pages/admin/Players'
import { adminService } from '@/services/adminService'

// A API devolve o id do usuário logado como número, apesar do tipo User dizer string.
vi.mock('@/hooks/useSession', () => ({
  useSession: () => ({ user: { id: 1, name: 'Ana', email: 'ana@example.com', role: 'admin' } }),
}))
vi.mock('@/services/adminService', () => ({ adminService: { getPlayers: vi.fn() } }))

const player = (id: number, display_name: string) => ({
  id, display_name, email: `${id}@example.com`, role: 'admin', banned_at: null, created_at: '2026-01-01',
})

it('AdminPlayers: Banir some na própria linha e continua nas outras', async () => {
  vi.mocked(adminService.getPlayers).mockResolvedValue({
    data: [player(1, 'Ana'), player(2, 'Bruno')],
    pagination: { page: 1, limit: 20, total: 2 },
  } as never)
  render(<AdminPlayers />)
  const own = (await screen.findByText('Ana')).closest('tr')!
  const other = screen.getByText('Bruno').closest('tr')!
  expect(within(own).queryByRole('button', { name: 'Banir' })).not.toBeInTheDocument()
  expect(within(other).getByRole('button', { name: 'Banir' })).toBeInTheDocument()
})

import { useCallback, useEffect, useState } from 'react'
import { plural } from '@/components/stats'
import { useSession } from '@/hooks/useSession'
import { adminService } from '@/services/adminService'
import { AdminHeader } from './AdminHeader'
import './Admin.css'

interface Player {
  id: number
  email: string
  display_name: string
  role: string
  banned_at: string | null
  created_at: string
}

interface PaginationInfo {
  page: number
  limit: number
  total: number
}

export function AdminPlayers() {
  const { user } = useSession()
  const [players, setPlayers] = useState<Player[]>([])
  const [pagination, setPagination] = useState<PaginationInfo | null>(null)
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [selectedPlayer, setSelectedPlayer] = useState<Player | null>(null)
  const [banReason, setBanReason] = useState('')
  const [showBanModal, setShowBanModal] = useState(false)

  const fetchPlayers = useCallback(async (p: number = 1) => {
    try {
      setLoading(true)
      setError(null)
      const data = await adminService.getPlayers({ page: p, limit: 20, search: search || undefined })
      setPlayers(data.data)
      setPagination(data.pagination)
      setPage(p)
    } catch {
      setError('Não foi possível carregar os jogadores.')
    } finally {
      setLoading(false)
    }
  }, [search])

  useEffect(() => {
    void fetchPlayers(1)
  }, [fetchPlayers])

  const handleBan = async () => {
    if (!selectedPlayer || !banReason.trim()) return
    try {
      await adminService.banPlayer(selectedPlayer.id, banReason)
      setShowBanModal(false)
      setBanReason('')
      setSelectedPlayer(null)
      void fetchPlayers(page)
    } catch {
      setError('Não foi possível banir o jogador.')
    }
  }

  const handleUnban = async (playerId: number) => {
    try {
      await adminService.unbanPlayer(playerId)
      void fetchPlayers(page)
    } catch {
      setError('Não foi possível desbanir o jogador.')
    }
  }

  const handleRole = async (playerId: number, role: 'player' | 'organizer') => {
    try {
      await adminService.setRole(playerId, role)
      void fetchPlayers(page)
    } catch {
      setError('Não foi possível mudar o papel.')
    }
  }

  const totalPages = pagination ? Math.max(1, Math.ceil(pagination.total / pagination.limit)) : 1
  const closeModal = () => { setShowBanModal(false); setSelectedPlayer(null); setBanReason('') }

  return (
    <div className="admin-page">
      <AdminHeader
        title="Jogadores"
        subtitle={pagination ? plural(pagination.total, 'cadastrado', 'cadastrados') : undefined}
      />

      <div className="toolbar">
        <div className="field">
          <label htmlFor="busca-jogador">Buscar</label>
          <input
            id="busca-jogador"
            type="search"
            placeholder="Nome ou email…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="search-input"
          />
        </div>
      </div>

      {error && <div className="error" role="alert">{error}</div>}
      {loading && players.length === 0 && <div className="loading" role="status">Carregando jogadores…</div>}
      {!loading && !error && players.length === 0 && <p className="empty">Nenhum jogador encontrado.</p>}

      {players.length > 0 && (
        <div className="table-wrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Nome</th>
                <th>Email</th>
                <th>Papel</th>
                <th>Status</th>
                <th>Ações</th>
              </tr>
            </thead>
            <tbody>
              {players.map((player) => (
                <tr key={player.id}>
                  <td><strong>{player.display_name}</strong></td>
                  <td className="cell-muted">{player.email}</td>
                  <td>
                    {player.role === 'admin' ? (
                      'admin'
                    ) : (
                      <select
                        aria-label={`Papel de ${player.display_name}`}
                        value={player.role}
                        onChange={(e) => void handleRole(player.id, e.target.value as 'player' | 'organizer')}
                      >
                        <option value="player">jogador</option>
                        <option value="organizer">organizador</option>
                      </select>
                    )}
                  </td>
                  <td>
                    {player.banned_at ? (
                      <span className="status-badge status-banned">Banido</span>
                    ) : (
                      <span className="status-badge status-active">Ativo</span>
                    )}
                  </td>
                  <td className="actions">
                    {player.banned_at ? (
                      <button onClick={() => handleUnban(player.id)} className="btn btn-sm btn-secondary">
                        Desbanir
                      </button>
                    ) : String(player.id) !== String(user?.id) && (
                      <button
                        onClick={() => { setSelectedPlayer(player); setShowBanModal(true) }}
                        className="btn btn-sm btn-danger"
                      >
                        Banir
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {pagination && players.length > 0 && (
        <div className="pagination">
          <button className="btn btn-sm btn-secondary" disabled={page <= 1} onClick={() => fetchPlayers(page - 1)}>
            Anterior
          </button>
          <span>Página {page} de {totalPages}</span>
          <button className="btn btn-sm btn-secondary" disabled={page >= totalPages} onClick={() => fetchPlayers(page + 1)}>
            Próxima
          </button>
        </div>
      )}

      {showBanModal && selectedPlayer && (
        <div className="modal-overlay">
          <div className="modal" role="dialog" aria-modal="true" aria-labelledby="ban-titulo">
            <h2 id="ban-titulo">Banir jogador</h2>
            <p>{selectedPlayer.display_name}</p>
            <label htmlFor="ban-motivo" className="field-label">Motivo</label>
            <textarea
              id="ban-motivo"
              placeholder="Por que este jogador está sendo banido?"
              value={banReason}
              onChange={(e) => setBanReason(e.target.value)}
              className="admin-textarea modal-textarea"
            />
            <div className="modal-actions">
              <button onClick={closeModal} className="btn btn-secondary">
                Cancelar
              </button>
              <button onClick={handleBan} className="btn btn-danger" disabled={!banReason.trim()}>
                Banir
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

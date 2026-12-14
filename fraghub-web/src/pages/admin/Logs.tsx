import { useCallback, useEffect, useState } from 'react'
import { adminService } from '@/services/adminService'
import { AdminHeader } from './AdminHeader'
import './Admin.css'

interface AuditLog {
  id: number
  admin_id: number
  action_type: string
  target_type?: string
  target_id?: number
  details: Record<string, unknown>
  ip_address?: string
  created_at: string
}

interface PaginationInfo {
  page: number
  limit: number
  total: number
}

const ACTION_TYPES = [
  'ban_player', 'unban_player', 'edit_player', 'create_player', 'change_role',
  'rcon_command', 'server_start', 'server_stop', 'server_restart',
  'plugin_config_read', 'plugin_config_write',
]

export function AdminLogs() {
  const [logs, setLogs] = useState<AuditLog[]>([])
  const [pagination, setPagination] = useState<PaginationInfo | null>(null)
  const [actionType, setActionType] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [selectedLog, setSelectedLog] = useState<AuditLog | null>(null)

  const fetchLogs = useCallback(async (p: number = 1) => {
    try {
      setLoading(true)
      setError(null)
      const data = await adminService.getLogs({ page: p, limit: 25, actionType: actionType || undefined })
      setLogs(data.data)
      setPagination(data.pagination)
    } catch {
      setError('Não foi possível carregar a auditoria.')
    } finally {
      setLoading(false)
    }
  }, [actionType])

  useEffect(() => {
    void fetchLogs(1)
  }, [fetchLogs])

  const page = pagination?.page ?? 1
  const totalPages = pagination ? Math.max(1, Math.ceil(pagination.total / pagination.limit)) : 1

  return (
    <div className="admin-page">
      <AdminHeader title="Auditoria" subtitle="Todas as ações feitas pelos admins." />

      <div className="toolbar">
        <div className="field">
          <label htmlFor="log-acao">Ação</label>
          <select id="log-acao" value={actionType} onChange={(e) => setActionType(e.target.value)} className="select-input">
            <option value="">Todas</option>
            {ACTION_TYPES.map((type) => (
              <option key={type} value={type}>{type}</option>
            ))}
          </select>
        </div>
      </div>

      {error && <div className="error" role="alert">{error}</div>}
      {loading && logs.length === 0 && <div className="loading" role="status">Carregando auditoria…</div>}
      {!loading && !error && logs.length === 0 && <p className="empty">Nenhum registro encontrado.</p>}

      {logs.length > 0 && (
        <div className="table-wrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Ação</th>
                <th>Alvo</th>
                <th>IP do admin</th>
                <th>Quando</th>
                <th><span className="sr-only">Detalhes</span></th>
              </tr>
            </thead>
            <tbody>
              {logs.map((log) => (
                <tr key={log.id}>
                  <td className="mono">{log.action_type}</td>
                  <td>{log.target_type} {log.target_id ? `#${log.target_id}` : ''}</td>
                  <td className="mono cell-muted">{log.ip_address || '-'}</td>
                  <td className="cell-muted">{new Date(log.created_at).toLocaleString('pt-BR')}</td>
                  <td>
                    <button onClick={() => setSelectedLog(log)} className="btn btn-sm btn-secondary">
                      Detalhes
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {pagination && logs.length > 0 && (
        <div className="pagination">
          <button className="btn btn-sm btn-secondary" disabled={page <= 1} onClick={() => fetchLogs(page - 1)}>
            Anterior
          </button>
          <span>Página {page} de {totalPages}</span>
          <button className="btn btn-sm btn-secondary" disabled={page >= totalPages} onClick={() => fetchLogs(page + 1)}>
            Próxima
          </button>
        </div>
      )}

      {selectedLog && (
        <div className="modal-overlay">
          <div className="modal" role="dialog" aria-modal="true" aria-labelledby="log-titulo">
            <h2 id="log-titulo">Registro #{selectedLog.id}</h2>
            <dl className="log-details">
              <dt>Ação</dt><dd className="mono">{selectedLog.action_type}</dd>
              <dt>Alvo</dt><dd>{selectedLog.target_type} #{selectedLog.target_id}</dd>
              <dt>Admin</dt><dd>#{selectedLog.admin_id}</dd>
              <dt>IP</dt><dd className="mono">{selectedLog.ip_address || 'desconhecido'}</dd>
              <dt>Quando</dt><dd>{new Date(selectedLog.created_at).toLocaleString('pt-BR')}</dd>
            </dl>
            <pre className="details-pre">{JSON.stringify(selectedLog.details, null, 2)}</pre>
            <div className="modal-actions">
              <button onClick={() => setSelectedLog(null)} className="btn btn-secondary">Fechar</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

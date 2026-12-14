import { useEffect, useState } from 'react'
import { adminService, type DashboardMetrics } from '@/services/adminService'
import { AdminHeader } from './AdminHeader'
import './Admin.css'

export function AdminDashboard() {
  const [metrics, setMetrics] = useState<DashboardMetrics | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    adminService
      .getDashboard()
      .then((res) => setMetrics(res.data))
      .catch(() => setError('Não foi possível carregar as métricas.'))
      .finally(() => setLoading(false))
  }, [])

  return (
    <div className="admin-page">
      <AdminHeader title="Visão geral" />

      {loading && <div className="loading" role="status">Carregando métricas…</div>}
      {error && <div className="error" role="alert">{error}</div>}

      {metrics && (
        <>
          <div className="metrics-grid">
            <div className="metric-card">
              <div className="metric-value">{metrics.total_players}</div>
              <div className="metric-label">Jogadores</div>
            </div>
            <div className="metric-card">
              <div className="metric-value">{metrics.matches_today}</div>
              <div className="metric-label">Partidas hoje</div>
            </div>
            <div className="metric-card">
              <div className="metric-value">{metrics.servers_online}</div>
              <div className="metric-label">Servidores online</div>
            </div>
          </div>

          <section className="admin-card">
            <h2>Auditoria recente</h2>
            {metrics.recent_logs.length === 0 ? (
              <p className="empty">Nenhuma ação registrada ainda.</p>
            ) : (
              <div className="table-wrap">
                <table className="logs-table">
                  <thead>
                    <tr>
                      <th>Ação</th>
                      <th>Alvo</th>
                      <th>Quando</th>
                    </tr>
                  </thead>
                  <tbody>
                    {metrics.recent_logs.map((log) => (
                      <tr key={log.id}>
                        <td className="mono">{log.action_type}</td>
                        <td>{log.target_type} #{log.target_id || '-'}</td>
                        <td className="cell-muted">{new Date(log.created_at).toLocaleString('pt-BR')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  )
}

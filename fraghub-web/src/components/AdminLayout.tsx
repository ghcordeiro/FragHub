import { Link, Navigate, NavLink, Outlet } from 'react-router-dom'
import { useSessionStore } from '@/store/sessionStore'
import { useSession } from '@/hooks/useSession'
import './AdminLayout.css'

const NAV = [
  { to: '/admin/dashboard', label: 'Visão geral' },
  { to: '/admin/players', label: 'Jogadores' },
  { to: '/admin/servers', label: 'Servidores' },
  { to: '/admin/logs', label: 'Auditoria' },
  { to: '/admin/config', label: 'Config. de plugins' },
]

export function AdminLayout() {
  const { user, isLoading } = useSession()
  const { clearSession } = useSessionStore()

  if (isLoading) return null
  if (!user) return <Navigate to="/login" replace />
  if (user.role !== 'admin') return <Navigate to="/" replace />

  return (
    <div className="admin-container">
      <aside className="admin-sidebar">
        <div className="admin-header">
          <Link to="/" className="admin-logo">
            FragHub
          </Link>
          <span className="admin-badge">Admin</span>
          <p className="admin-user">{user.email}</p>
        </div>

        <nav className="admin-nav" aria-label="Painel admin">
          {NAV.map((item) => (
            <NavLink key={item.to} to={item.to} className="nav-link">
              {item.label}
            </NavLink>
          ))}
        </nav>

        <div className="admin-footer">
          <Link to="/" className="nav-link">
            ← Voltar ao portal
          </Link>
          <button
            className="logout-btn"
            onClick={() => {
              clearSession()
              window.location.href = '/'
            }}
          >
            Sair
          </button>
        </div>
      </aside>

      <main className="admin-main">
        <Outlet />
      </main>
    </div>
  )
}

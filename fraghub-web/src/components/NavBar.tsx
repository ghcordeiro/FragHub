import { useEffect, useState } from 'react'
import { Link, NavLink, useLocation } from 'react-router-dom'
import { useSession } from '@/hooks/useSession'
import { PlayerAvatar } from '@/components/PlayerAvatar'
import { SKINS_ENABLED } from '@/services/http'
import styles from './NavBar.module.css'

const PUBLIC_NAV_LINKS = [
  { to: '/leaderboard', label: 'Leaderboard' },
  { to: '/matches', label: 'Partidas' },
  { to: '/noite', label: 'Noite de jogo' },
]

const AUTH_NAV_LINKS = [
  { to: '/queue', label: 'Fila' },
  ...(SKINS_ENABLED ? [{ to: '/skins', label: 'Skins' }] : []),
]

export function NavBar() {
  const [menuOpen, setMenuOpen] = useState(false)
  const { user, isAuthenticated, logout } = useSession()
  const { pathname } = useLocation()

  // Fecha o menu ao trocar de rota (inclui voltar/avançar do navegador).
  const [lastPath, setLastPath] = useState(pathname)
  if (pathname !== lastPath) {
    setLastPath(pathname)
    setMenuOpen(false)
  }

  useEffect(() => {
    if (!menuOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [menuOpen])

  const navLinks = isAuthenticated
    ? [...PUBLIC_NAV_LINKS, ...AUTH_NAV_LINKS]
    : PUBLIC_NAV_LINKS

  return (
    <nav className={styles.nav} aria-label="Principal">
      <div className={styles.inner}>
        <Link to="/" className={styles.logo}>
          FRAGHUB<span className={styles.logoDot} aria-hidden="true" />
        </Link>

        <div className={styles.links}>
          {navLinks.map(({ to, label }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                `${styles.link}${isActive ? ` ${styles.active}` : ''}`
              }
            >
              {label}
            </NavLink>
          ))}
        </div>

        <div className={styles.actions}>
          {isAuthenticated && user ? (
            <>
              <NavLink
                to="/players/me"
                className={({ isActive }) =>
                  `${styles.btnGhost}${isActive ? ` ${styles.active}` : ''}`
                }
                title={user.name}
                style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
              >
                {user.avatarUrl && <PlayerAvatar avatarUrl={user.avatarUrl} name={user.name} size={24} />}
                {user.name.length > 18 ? `${user.name.slice(0, 16)}…` : user.name}
              </NavLink>
              {user.role === 'admin' && (
                <NavLink
                  to="/admin/dashboard"
                  className={({ isActive }) =>
                    `${styles.btnGhost}${isActive ? ` ${styles.active}` : ''}`
                  }
                >
                  Admin
                </NavLink>
              )}
              <button className={styles.logoutBtn} onClick={logout}>
                Logout
              </button>
            </>
          ) : (
            <>
              <Link to="/login" className={styles.btnGhost}>
                Login
              </Link>
              <Link to="/register" className={styles.btnPrimary}>
                Registrar
              </Link>
            </>
          )}
        </div>

        <button
          className={styles.hamburger}
          type="button"
          aria-label={menuOpen ? 'Fechar menu' : 'Abrir menu'}
          aria-expanded={menuOpen}
          aria-controls="menu-mobile"
          onClick={() => setMenuOpen((o) => !o)}
        >
          <svg width="22" height="22" viewBox="0 0 22 22" fill="none" aria-hidden="true">
            {menuOpen ? (
              <>
                <line x1="4" y1="4" x2="18" y2="18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                <line x1="18" y1="4" x2="4" y2="18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              </>
            ) : (
              <>
                <line x1="3" y1="6" x2="19" y2="6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                <line x1="3" y1="11" x2="19" y2="11" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                <line x1="3" y1="16" x2="19" y2="16" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              </>
            )}
          </svg>
        </button>
      </div>

      <div
        id="menu-mobile"
        className={`${styles.mobileMenu}${menuOpen ? ` ${styles.open}` : ''}`}
        hidden={!menuOpen}
      >
        {navLinks.map(({ to, label }) => (
          <NavLink
            key={to}
            to={to}
            className={({ isActive }) =>
              `${styles.mobileLink}${isActive ? ` ${styles.active}` : ''}`
            }
            onClick={() => setMenuOpen(false)}
          >
            {label}
          </NavLink>
        ))}
        {isAuthenticated && user ? (
          <>
            <NavLink
              to="/players/me"
              className={styles.mobileLink}
              onClick={() => setMenuOpen(false)}
            >
              {user.name}
            </NavLink>
            {user.role === 'admin' && (
              <NavLink
                to="/admin/dashboard"
                className={styles.mobileLink}
                onClick={() => setMenuOpen(false)}
              >
                Admin
              </NavLink>
            )}
            <button
              className={styles.mobileLink}
              onClick={() => {
                logout()
                setMenuOpen(false)
              }}
            >
              Logout
            </button>
          </>
        ) : (
          <>
            <Link to="/login" className={styles.mobileLink} onClick={() => setMenuOpen(false)}>
              Login
            </Link>
            <Link to="/register" className={styles.mobileLink} onClick={() => setMenuOpen(false)}>
              Registrar
            </Link>
          </>
        )}
      </div>
    </nav>
  )
}

import type { ReactNode } from 'react'

export function AdminHeader({ title, subtitle }: { title: string; subtitle?: ReactNode }) {
  return (
    <header className="admin-page-header">
      <p className="admin-page-tag">Painel admin</p>
      <h1>{title}</h1>
      {subtitle && <p className="admin-subtitle">{subtitle}</p>}
    </header>
  )
}

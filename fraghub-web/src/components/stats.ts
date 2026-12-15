import type { MatchResult } from '@/types/player'

/** Número ou "—" quando o dado não existe (partida antiga). */
export const fmt = (v: number | null | undefined, digits = 0) =>
  v == null ? '—' : v.toLocaleString('pt-BR', { minimumFractionDigits: digits, maximumFractionDigits: digits })

/** Número com a palavra no singular ou no plural: 1 rodada, 2 rodadas (0 vai no plural). */
export const plural = (n: number, singular: string, plural: string) =>
  `${n.toLocaleString('pt-BR')} ${n === 1 ? singular : plural}`

export const signed = (v: number | null | undefined) =>
  v == null ? '—' : v > 0 ? `+${v}` : v < 0 ? `−${Math.abs(v)}` : '0'

export const RESULT = {
  win: { short: 'V', label: 'Vitória' },
  loss: { short: 'D', label: 'Derrota' },
  draw: { short: 'E', label: 'Empate' },
} satisfies Record<MatchResult, { short: string; label: string }>

/** de_dust2 → Dust II; nomes desconhecidos perdem o prefixo e ganham maiúscula. */
export function mapName(map: string): string {
  const known: Record<string, string> = { de_dust2: 'Dust II' }
  if (known[map]) return known[map]
  const base = map.replace(/^(de|cs|ar)_/, '').replace(/_/g, ' ')
  return base.charAt(0).toUpperCase() + base.slice(1)
}

export const shortDate = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' }) : '—'

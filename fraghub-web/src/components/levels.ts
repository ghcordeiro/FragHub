// Faixas da escala do FragHub (a API decide o nível pelo ELO em utils/elo.ts; aqui só nome e cor).
export const TIERS = [
  { name: 'Recruta', color: '#8a94a3' },
  { name: 'Soldado', color: '#3fb6a8' },
  { name: 'Combatente', color: '#5b8ccc' },
  { name: 'Veterano', color: '#e8b000' },
  { name: 'Comandante', color: '#b48cff' },
] as const

export function tierOf(level: number) {
  return TIERS[Math.min(4, Math.max(0, Math.floor((level - 1) / 2)))]
}

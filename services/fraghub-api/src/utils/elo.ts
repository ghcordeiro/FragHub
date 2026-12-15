/**
 * Escala de níveis do FragHub (1–10), derivada do ELO. Escala própria: quem chega (1000) entra no 5, no meio, e sobe
 * ou desce em degraus de 50 a 75 pontos perto do início (≈ 3 a 5 vitórias com K = 30), mais largos no topo.
 * Cinco faixas com nome, duas por faixa (o portal dá a cor).
 * Tabela documentada em docs/dev/specs/project/LEVELS.md; o plugin fraghub-tags mostra só o número.
 */
export const ELO_LEVELS = [
  { level: 1, min: 0 },
  { level: 2, min: 800 },
  { level: 3, min: 875 },
  { level: 4, min: 950 },
  { level: 5, min: 1000 },
  { level: 6, min: 1050 },
  { level: 7, min: 1125 },
  { level: 8, min: 1200 },
  { level: 9, min: 1300 },
  { level: 10, min: 1450 },
] as const;

export const LEVEL_TIERS = ['Recruta', 'Soldado', 'Combatente', 'Veterano', 'Comandante'] as const;

export function levelFromEloRating(elo: number | null | undefined): number | null {
  if (elo == null || Number.isNaN(elo)) {
    return null;
  }
  let level = 1;
  for (const b of ELO_LEVELS) if (elo >= b.min) level = b.level;
  return level;
}

/** Nível, faixa e quanto falta para o próximo (null no 10). */
export function levelProgress(elo: number): {
  level: number;
  tier: string;
  min: number;
  next: number | null;
} {
  const level = levelFromEloRating(elo) ?? 1;
  return {
    level,
    tier: LEVEL_TIERS[Math.floor((level - 1) / 2)],
    min: ELO_LEVELS[level - 1].min,
    next: level < 10 ? ELO_LEVELS[level].min : null,
  };
}

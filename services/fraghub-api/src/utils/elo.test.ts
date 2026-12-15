import { describe, expect, it } from 'vitest';
import { levelFromEloRating, levelProgress } from './elo';

describe('escala de níveis do FragHub', () => {
  it('null/NaN não têm nível', () => {
    expect(levelFromEloRating(null)).toBeNull();
    expect(levelFromEloRating(undefined)).toBeNull();
    expect(levelFromEloRating(NaN)).toBeNull();
  });

  it('limites de cada nível', () => {
    const casos: Array<[number, number]> = [
      [0, 1],
      [799, 1],
      [800, 2],
      [874.9, 2],
      [875, 3],
      [950, 4],
      [999, 4],
      [1000, 5], // ELO inicial
      [1049, 5],
      [1050, 6],
      [1125, 7],
      [1200, 8],
      [1299, 8],
      [1300, 9],
      [1449, 9],
      [1450, 10],
      [99999, 10],
    ];
    for (const [elo, nivel] of casos) expect([elo, levelFromEloRating(elo)]).toEqual([elo, nivel]);
  });

  it('faixa e próximo nível', () => {
    expect(levelProgress(1000)).toEqual({ level: 5, tier: 'Combatente', min: 1000, next: 1050 });
    expect(levelProgress(985)).toEqual({ level: 4, tier: 'Soldado', min: 950, next: 1000 });
    expect(levelProgress(650)).toEqual({ level: 1, tier: 'Recruta', min: 0, next: 800 });
    expect(levelProgress(1250)).toEqual({ level: 8, tier: 'Veterano', min: 1200, next: 1300 });
    expect(levelProgress(2100)).toEqual({ level: 10, tier: 'Comandante', min: 1450, next: null });
  });
});

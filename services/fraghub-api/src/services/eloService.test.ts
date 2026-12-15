import { describe, expect, it } from 'vitest';
import {
  computeMatchElo,
  expectedScore,
  getLevelFromElo,
  impactScore,
  marginFactor,
  teamBase,
  type EloPlayer,
} from './eloService';

const p = (
  userId: number | null,
  team: 'team1' | 'team2',
  kills: number,
  deaths: number,
  extra: Partial<EloPlayer> = {},
): EloPlayer => ({
  userId,
  team,
  elo: 1000,
  kills,
  deaths,
  assists: 3,
  mvps: 1,
  damage: null,
  kills3k: null,
  kills4k: null,
  kills5k: null,
  clutch1v1: null,
  clutch1v2: null,
  ...extra,
});

/** 5x5 com todo mundo igual: 16 kills e 16 mortes em 22 rodadas. */
const lobbyIgual = () => [
  ...[1, 2, 3, 4, 5].map((id) => p(id, 'team1', 16, 16)),
  ...[6, 7, 8, 9, 10].map((id) => p(id, 'team2', 16, 16)),
];

describe('Elo de time', () => {
  it('esperado 0.5 para médias iguais e maior para o time mais forte', () => {
    expect(expectedScore(1000, 1000)).toBe(0.5);
    expect(expectedScore(1200, 1000)).toBeGreaterThan(0.75);
  });

  it('placar elástico pesa pouco: 13-11 < 13-2 < 13-0', () => {
    expect(marginFactor(13, 11)).toBeCloseTo(0.93, 2);
    expect(marginFactor(13, 2)).toBeCloseTo(1.07, 2);
    expect(marginFactor(0, 13)).toBeCloseTo(1.1, 5);
  });

  it('base ±K/2 em times iguais; vencedor nunca recebe base ≤ 0', () => {
    expect(teamBase(1000, 1000, true, 1, 30)).toBe(15);
    expect(teamBase(1000, 1000, false, 1, 30)).toBe(-15);
    expect(teamBase(2000, 800, true, 1, 30)).toBe(1); // favorito absurdo ainda ganha 1
    expect(teamBase(800, 2000, false, 1, 30)).toBe(-1);
  });
});

describe('impacto', () => {
  it('cresce com kills, dano, multi-kills e clutches', () => {
    const base = impactScore(p(1, 'team1', 16, 16), 22);
    expect(impactScore(p(1, 'team1', 22, 16), 22)).toBeGreaterThan(base);
    expect(impactScore(p(1, 'team1', 16, 16, { kills4k: 1, clutch1v2: 1 }), 22)).toBeGreaterThan(
      base,
    );
    expect(impactScore(p(1, 'team1', 16, 16, { damage: 22 * 110 }), 22)).toBeGreaterThan(
      impactScore(p(1, 'team1', 16, 16, { damage: 22 * 50 }), 22),
    );
  });
});

describe('computeMatchElo', () => {
  const match = { winner: 'team1' as const, team1Score: 13, team2Score: 9 };

  it('lobby igual: só a base, mesma para o time, soma base + desempenho', () => {
    const out = computeMatchElo(match, lobbyIgual(), 30);
    const b = Math.round(30 * marginFactor(13, 9) * 0.5);
    expect(out.filter((r) => r.team === 'team1').every((r) => r.change === b)).toBe(true);
    expect(out.filter((r) => r.team === 'team2').every((r) => r.change === -b)).toBe(true);
    for (const r of out) {
      expect(r.base + r.performance).toBe(r.change);
      expect(r.eloAfter).toBe(r.eloBefore + r.change);
    }
  });

  it('destaque do time perdedor perde menos; fraco do vencedor ganha menos; limite ±50% da base', () => {
    const lobby = lobbyIgual();
    lobby[0] = p(1, 'team1', 6, 20); // fraco no vencedor
    lobby[5] = p(6, 'team2', 30, 12); // destaque no perdedor
    const out = computeMatchElo(match, lobby, 30);
    const by = (id: number) => out.find((r) => r.userId === id)!;
    const base = by(2).base;
    expect(by(1).change).toBeLessThan(by(2).change);
    expect(by(1).change).toBeGreaterThan(0);
    expect(by(6).change).toBeGreaterThan(by(7).change);
    expect(by(6).change).toBeLessThan(0);
    for (const r of out) expect(Math.abs(r.performance)).toBeLessThanOrEqual(Math.ceil(base / 2));
  });

  it('time mais fraco que vence ganha mais', () => {
    const lobby = lobbyIgual().map((x) => ({ ...x, elo: x.team === 'team1' ? 900 : 1100 }));
    const out = computeMatchElo(match, lobby, 30);
    expect(out[0].base).toBeGreaterThan(Math.round(30 * marginFactor(13, 9) * 0.5));
  });

  it('jogador sem conta conta na média do lobby mas não recebe ELO', () => {
    const lobby = lobbyIgual();
    lobby[9] = p(null, 'team2', 40, 5);
    const out = computeMatchElo(match, lobby, 30);
    expect(out).toHaveLength(9);
    // o sem-conta puxa a média para cima: os demais ficam abaixo dela
    expect(out.find((r) => r.userId === 1)!.performance).toBeLessThan(0);
  });
});

describe('getLevelFromElo', () => {
  it('usa a escala do FragHub (utils/elo) e cai no 1 sem ELO válido', () => {
    expect(getLevelFromElo(1000)).toBe(5);
    expect(getLevelFromElo(1450)).toBe(10);
    expect(getLevelFromElo(NaN)).toBe(1);
  });
});

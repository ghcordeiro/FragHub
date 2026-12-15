import { describe, expect, it } from 'vitest';
import {
  adr,
  byMap,
  currentStreak,
  fraghubRating,
  hsPercent,
  kdr,
  matchLine,
  matchResult,
  parseRoundHistory,
  scoreboardLine,
  summarize,
  type PlayerMatchRow,
} from './playerStatsService';

const row = (o: Partial<PlayerMatchRow> = {}): PlayerMatchRow => ({
  matchId: 1,
  map: 'de_dust2',
  playedAt: '2026-12-14T22:00:00Z',
  winner: 'team1',
  team1Score: 13,
  team2Score: 9,
  team: 'team1',
  kills: 20,
  deaths: 15,
  assists: 4,
  headshots: 10,
  mvps: 3,
  damage: null,
  utilityDamage: null,
  enemiesFlashed: null,
  kills2k: null,
  kills3k: null,
  kills4k: null,
  kills5k: null,
  clutch1v1: null,
  clutch1v2: null,
  eloChange: null,
  ...o,
});

describe('métricas básicas', () => {
  it('K/D com 2 casas; sem mortes vale as kills', () => {
    expect(kdr(20, 15)).toBe(1.33);
    expect(kdr(7, 0)).toBe(7);
  });

  it('HS% e ADR com 1 casa; ADR null sem dado de dano', () => {
    expect(hsPercent(10, 20)).toBe(50);
    expect(hsPercent(0, 0)).toBe(0);
    expect(adr(1870, 22)).toBe(85);
    expect(adr(null, 22)).toBeNull();
    expect(adr(500, 0)).toBeNull();
  });

  it('resultado pelo time do jogador contra o vencedor da partida', () => {
    expect(matchResult('team1', 'team1')).toBe('win');
    expect(matchResult('team2', 'team1')).toBe('loss');
    expect(matchResult('team2', 'draw')).toBe('draw');
    expect(matchResult(null, 'team1')).toBe('draw');
  });
});

describe('Rating FragHub', () => {
  it('jogador médio ≈ 1.00, com ou sem dano', () => {
    // 0.68 KPR, 0.68 DPR, 75 ADR em 100 rodadas
    expect(fraghubRating(68, 68, 100, 7500)).toBe(1);
    expect(fraghubRating(68, 68, 100, null)).toBe(1);
  });

  it('mais kills e mais dano sobem o rating; sem rodadas não tem rating', () => {
    expect(fraghubRating(30, 12, 22, 2400)!).toBeGreaterThan(fraghubRating(15, 12, 22, 2400)!);
    expect(fraghubRating(15, 12, 22, 2400)!).toBeGreaterThan(fraghubRating(15, 12, 22, 1200)!);
    expect(fraghubRating(10, 10, 0, null)).toBeNull();
  });
});

describe('linha de partida', () => {
  it('placar do ponto de vista do jogador, ADR e variação de ELO', () => {
    const l = matchLine(row({ team: 'team2', damage: 1650, eloChange: -12 }));
    expect(l.result).toBe('loss');
    expect(l.score).toEqual({ own: 9, opp: 13 });
    expect(l.rounds).toBe(22);
    expect(l.adr).toBe(75);
    expect(l.eloChange).toBe(-12);
  });

  it('placar da partida com +/-, ADR e rating', () => {
    const p = scoreboardLine(
      {
        steamId: '76561198000000001',
        userId: 5,
        displayName: 'Ana',
        avatarUrl: null,
        team: 'team1',
        kills: 20,
        deaths: 15,
        assists: 4,
        headshots: 10,
        mvps: 3,
        score: 50,
        damage: 2200,
        utilityDamage: 120,
        enemiesFlashed: 6,
        kills2k: 3,
        kills3k: 1,
        kills4k: 0,
        kills5k: 0,
        clutch1v1: 1,
        clutch1v2: 0,
        eloChange: 18,
        eloAfter: 1018,
      },
      22,
    );
    expect(p).toMatchObject({ userId: '5', plusMinus: 5, adr: 100, hsPercent: 50, eloChange: 18 });
    expect(p.rating).toBeGreaterThan(1);
  });
});

describe('carreira', () => {
  const rows = [
    row({ matchId: 4, map: 'de_mirage', damage: 2000, kills2k: 2, clutch1v1: 1 }), // vitória (mais recente)
    row({ matchId: 3, map: 'de_mirage', damage: 1500, kills2k: 1, clutch1v1: 0 }), // vitória
    row({ matchId: 2, team: 'team2', kills: 10, deaths: 18 }), // derrota, sem dano (antiga)
    row({ matchId: 1, winner: 'draw', team1Score: 12, team2Score: 12 }),
  ];

  it('win rate conta empate como não-vitória; sequência atual pela mais recente', () => {
    const s = summarize(rows);
    expect(s).toMatchObject({ matchesPlayed: 4, wins: 2, losses: 1, draws: 1, winRate: 50 });
    expect(s.streak).toEqual({ result: 'win', count: 2 });
    expect(s.form).toEqual(['win', 'win', 'loss', 'draw']);
    expect(currentStreak([])).toBeNull();
  });

  it('ADR só das partidas com dano; multi-kills e clutches null quando nenhuma partida tem', () => {
    const s = summarize(rows);
    expect(s.adr).toBe(79.5); // (2000 + 1500) / 44
    expect(s.multiKills).toEqual({ k2: 3, k3: null, k4: null, k5: null });
    expect(s.clutches).toEqual({ v1: 1, v2: null });
    expect(s.kdr).toBe(kdr(70, 63));
    expect(s.hsPercent).toBe(57.1); // 40 / 70
    expect(summarize([]).adr).toBeNull();
    expect(summarize([]).rating).toBeNull();
  });

  it('por mapa: partidas, win rate e K/D, do mais jogado', () => {
    expect(byMap(rows)).toEqual([
      {
        map: 'de_mirage',
        matches: 2,
        wins: 2,
        winRate: 100,
        kdr: 1.33,
        adr: 79.5,
        rating: expect.any(Number),
      },
      {
        map: 'de_dust2',
        matches: 2,
        wins: 0,
        winRate: 0,
        kdr: kdr(30, 33),
        adr: null,
        rating: expect.any(Number),
      },
    ]);
  });
});

describe('round_history', () => {
  it('aceita texto JSON ou array; descarta lixo', () => {
    expect(parseRoundHistory('["team1","team2"]')).toEqual(['team1', 'team2']);
    expect(parseRoundHistory(['team2'])).toEqual(['team2']);
    expect(parseRoundHistory('x')).toBeNull();
    expect(parseRoundHistory(null)).toBeNull();
    expect(parseRoundHistory('["team3"]')).toBeNull();
  });
});

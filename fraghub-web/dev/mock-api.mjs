// Mock da fraghub-api para dev e screenshots: serve o dist e responde /api com dados fictícios.
// Uso: npm run build && node dev/mock-api.mjs dist [porta]. Com MOCK_FAIL=1 toda rota /api responde 500.
// Com MOCK_SKINS_DIR=<pasta com os *_en.json do WeaponPaints> entra logado e serve /api/skins.
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
const DIST = path.resolve(process.argv[2] ?? 'dist')
const PORT = Number(process.argv[3] ?? 4173)
const names = [
  'kRaken',
  'mibr_fan',
  'zeus99',
  'paozinho',
  'shroudless',
  'tchelo',
  'b1tz',
  'nandokas',
  'v1ctor',
  'jotape',
  'lulu',
  'dudaaa',
]
// Mesma escala de services/fraghub-api/src/utils/elo.ts.
const LV = [0, 800, 875, 950, 1000, 1050, 1125, 1200, 1300, 1450]
const TIER = ['Recruta', 'Soldado', 'Combatente', 'Veterano', 'Comandante']
const level = (elo) => LV.filter((m) => elo >= m).length
const levelInfo = (elo) => {
  const l = level(elo)
  return { level: l, tier: TIER[Math.floor((l - 1) / 2)], min: LV[l - 1], next: LV[l] ?? null }
}
const players = names.map((n, i) => {
  const elo = 1520 - i * 52
  return {
    id: i + 1,
    displayName: n,
    level: level(elo),
    eloRating: elo,
    steamId: `7656119800000${1000 + i}`,
    stats: {
      wins: 40 - i * 2,
      losses: 18 + i,
      matchesPlayed: 58 - i,
      kdr: +(1.62 - i * 0.07).toFixed(2),
    },
  }
})
const maps = [
  'de_mirage',
  'de_inferno',
  'de_nuke',
  'de_ancient',
  'de_anubis',
  'de_dust2',
  'de_vertigo',
]
const day = 86400000,
  now = Date.parse('2026-12-11T23:00:00Z')
const matches = Array.from({ length: 14 }, (_, i) => {
  const a = 13 + (i % 4),
    b = 6 + ((i * 3) % 7)
  return {
    id: 100 - i,
    game: 'cs2',
    map: maps[i % maps.length],
    team1Score: i % 3 ? a : b,
    team2Score: i % 3 ? b : a,
    winner: i % 3 ? 'team1' : 'team2',
    durationSeconds: 2400 + i * 60,
    playedAt: new Date(now - (i * day) / 2).toISOString(),
    playerCount: 10,
  }
})
const seq = (a, b) =>
  Array.from({ length: a + b }, (_, i) => ((i * 7) % 5 < 3 ? 'team1' : 'team2'))
const detail = (id) => {
  const m = matches.find((x) => x.id === +id) || matches[0]
  const rounds = m.team1Score + m.team2Score
  // Ajusta a sequência para bater com o placar.
  const hist = seq(m.team1Score, m.team2Score)
  let t1 = hist.filter((w) => w === 'team1').length
  for (let i = hist.length - 1; t1 !== m.team1Score && i >= 0; i--) {
    if (t1 > m.team1Score && hist[i] === 'team1') (hist[i] = 'team2'), t1--
    else if (t1 < m.team1Score && hist[i] === 'team2') (hist[i] = 'team1'), t1++
  }
  return {
    ...m,
    rounds,
    roundHistory: +id === 99 ? null : hist,
    players: players.slice(0, 10).map((p, i) => {
      const kills = 24 - i,
        deaths = 12 + (i % 5),
        damage = (110 - i * 6) * rounds,
        team = i < 5 ? 'team1' : 'team2'
      const won = m.winner === team
      return {
        steamId: p.steamId,
        userId: String(p.id),
        displayName: p.displayName,
        avatarUrl: null,
        team,
        kills,
        deaths,
        assists: 3 + (i % 4),
        headshots: 10 - (i % 6),
        mvps: 4 - (i % 4),
        score: 60 - i * 3,
        kdr: +(kills / deaths).toFixed(2),
        plusMinus: kills - deaths,
        hsPercent: Math.round(((10 - (i % 6)) / kills) * 1000) / 10,
        adr: Math.round((damage / rounds) * 10) / 10,
        rating: +(1.45 - i * 0.07).toFixed(2),
        utilityDamage: 80 + i * 5,
        enemiesFlashed: 3 + (i % 3),
        multiKills: { k2: 3, k3: 1, k4: i === 0 ? 1 : 0, k5: 0 },
        clutches: { v1: i % 2, v2: 0 },
        eloChange: won ? 18 - (i % 5) * 2 : -(12 + (i % 5) * 2),
        eloAfter: p.eloRating,
      }
    }),
  }
}
const profile = (id) => {
  if (+id === 99)
    return {
      id: 99,
      displayName: 'novato_sem_jogo',
      level: 5,
      levelInfo: levelInfo(1000),
      eloRating: 1000,
      steamId: null,
      role: 'player',
      createdAt: '2026-12-01T00:00:00Z',
    }
  const p = players.find((x) => x.id === +id) || players[0]
  return { ...p, levelInfo: levelInfo(p.eloRating), role: 'player', createdAt: '2026-04-01T00:00:00Z' }
}
const statsOf = (id) => {
  if (+id === 99)
    return {
      matchesPlayed: 0, wins: 0, losses: 0, draws: 0, winRate: 0, kills: 0, deaths: 0, assists: 0, headshots: 0,
      mvps: 0, rounds: 0, kdr: 0, kpr: 0, hsPercent: 0, adr: null, rating: null, streak: null, form: [],
      multiKills: { k2: null, k3: null, k4: null, k5: null }, clutches: { v1: null, v2: null },
      utilityDamage: null, enemiesFlashed: null, maps: [],
    }
  return {
    matchesPlayed: 56, wins: 34, losses: 21, draws: 1, winRate: 60.7, kills: 1210, deaths: 980, assists: 300,
    headshots: 587, mvps: 98, rounds: 1290, kdr: 1.23, kpr: 0.94, hsPercent: 48.5, adr: 88.4, rating: 1.18,
    streak: { result: 'win', count: 3 }, form: ['win', 'win', 'win', 'loss', 'win'],
    multiKills: { k2: 141, k3: 38, k4: 9, k5: 2 }, clutches: { v1: 17, v2: 5 },
    utilityDamage: 4120, enemiesFlashed: 312,
    maps: maps.map((map, i) => ({
      map, matches: 14 - i * 2, wins: 8 - i, winRate: Math.round(((8 - i) / (14 - i * 2)) * 1000) / 10,
      kdr: +(1.4 - i * 0.08).toFixed(2), adr: i === 6 ? null : 95 - i * 3, rating: +(1.3 - i * 0.05).toFixed(2),
    })),
  }
}
const elo = Array.from({ length: 20 }, (_, i) => {
  const change = i % 3 ? 14 + (i % 4) * 3 : -(10 + (i % 5) * 2)
  const base = change > 0 ? 15 : -15
  return {
    matchId: 80 + i,
    eloAfter: 1250 + Math.round(Math.sin(i / 2) * 40) + i * 9,
    change,
    base,
    performance: change - base,
    result: change > 0 ? 'win' : 'loss',
    timestamp: new Date(now - (20 - i) * day).toISOString(),
    map: maps[i % maps.length],
  }
})
const pm = matches.slice(0, 10).map((m, i) => {
  const own = m.winner === 'team1' ? Math.max(m.team1Score, m.team2Score) : Math.min(m.team1Score, m.team2Score)
  const opp = m.team1Score + m.team2Score - own
  return {
    matchId: m.id,
    map: m.map,
    playedAt: m.playedAt,
    result: own > opp ? 'win' : own < opp ? 'loss' : 'draw',
    score: { own, opp },
    rounds: own + opp,
    kills: 18 + (i % 7),
    deaths: 12 + (i % 5),
    assists: 4,
    mvps: 2,
    kdr: +((18 + (i % 7)) / (12 + (i % 5))).toFixed(2),
    hsPercent: 45 + i,
    adr: i > 7 ? null : 92 - i * 3,
    rating: i > 7 ? +(1.02 + i * 0.01).toFixed(2) : +(1.32 - i * 0.06).toFixed(2),
    eloChange: own > opp ? 16 + (i % 3) : -(13 + (i % 3)),
  }
})
const meta = (total, limit = 20) => ({
  total,
  page: 1,
  limit,
  totalPages: Math.ceil(total / limit),
})
const SKINS = process.env.MOCK_SKINS_DIR
const me = {
  id: '1',
  email: 'kraken@x.com',
  name: 'kRaken',
  role: 'player',
  steamId: '76561198000001000',
}
const sk = (team, def, paint) => ({
  steamid: me.steamId,
  weapon_team: team,
  weapon_defindex: def,
  weapon_paint_id: paint,
  weapon_wear: 0.01,
  weapon_seed: 0,
  weapon_nametag: null,
  weapon_stattrak: 0,
  stickers: [],
  keychain: null,
})
const loadout = {
  skins: [
    sk(3, 61, 653),
    sk(3, 16, 309),
    sk(3, 9, 344),
    sk(3, 507, 568),
    sk(3, 5032, 10010),
    { ...sk(2, 7, 180), stickers: [{ slot: 0, id: 1, wear: 0 }], keychain: { id: 1 } },
    sk(2, 4, 437),
  ],
  knives: [{ steamid: me.steamId, weapon_team: 3, knife: 'weapon_knife_karambit' }],
  gloves: [{ steamid: me.steamId, weapon_team: 3, weapon_defindex: 5032 }],
  agents: [
    {
      steamid: me.steamId,
      agent_ct: 'ctm_st6/ctm_st6_variantj',
      agent_t: 'tm_professional/tm_professional_varf5',
    },
  ],
  music: [{ steamid: me.steamId, weapon_team: 3, music_id: 3 }],
  pins: [],
}
function skinsApi(p) {
  if (p === '/auth/refresh') return { accessToken: 'mock', user: me }
  if (p === '/skins/loadout') return loadout
  const m = p.match(/^\/skins\/catalog\/([\w.-]+\.json)$/)
  if (m && fs.existsSync(path.join(SKINS, m[1])))
    return JSON.parse(fs.readFileSync(path.join(SKINS, m[1]), 'utf8'))
  return null
}
function api(u) {
  const p = u.pathname.replace(/^\/api/, '')
  if (SKINS && (p === '/auth/refresh' || p.startsWith('/skins/'))) return skinsApi(p)
  if (p === '/players') return { data: players, meta: meta(players.length, 25) }
  if (p === '/matches') return { data: matches, meta: meta(matches.length) }
  let m
  if ((m = p.match(/^\/matches\/(\d+)$/))) return detail(m[1])
  if ((m = p.match(/^\/players\/(\d+)\/elo-history$/))) return { history: m[1] === '99' ? [] : elo }
  if ((m = p.match(/^\/players\/(\d+)\/stats$/))) return statsOf(m[1])
  if ((m = p.match(/^\/players\/(\d+)\/matches$/)))
    return m[1] === '99' ? { data: [], meta: meta(0, 10) } : { data: pm, meta: { ...meta(56, 10), total: 56 } }
  if ((m = p.match(/^\/players\/(\d+)$/))) return profile(m[1])
  if (p === '/live') return { isLive: false }
  return null
}
const types = {
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.html': 'text/html',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
}
http
  .createServer((req, res) => {
    const u = new URL(req.url, 'http://x')
    if (u.pathname.startsWith('/api/') && process.env.MOCK_FAIL) {
      res.writeHead(500, { 'content-type': 'application/json' })
      return res.end('{"error":"mock"}')
    }
    if (u.pathname.startsWith('/api/')) {
      const body = api(u)
      res.writeHead(body ? 200 : 401, { 'content-type': 'application/json' })
      return res.end(JSON.stringify(body ?? { error: 'unauthorized' }))
    }
    let f = path.join(DIST, decodeURIComponent(u.pathname))
    if (!f.startsWith(DIST) || !fs.existsSync(f) || fs.statSync(f).isDirectory())
      f = path.join(DIST, 'index.html')
    res.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' })
    fs.createReadStream(f).pipe(res)
  })
  .listen(PORT, '127.0.0.1', () => console.log(`mock em http://127.0.0.1:${PORT}`))

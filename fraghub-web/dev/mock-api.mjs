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
const players = names.map((n, i) => ({
  id: i + 1,
  displayName: n,
  level: Math.max(1, 10 - i),
  eloRating: 2150 - i * 105,
  steamId: `7656119800000${1000 + i}`,
  stats: { wins: 40 - i * 2, losses: 18 + i, kdr: +(1.62 - i * 0.07).toFixed(2) },
}))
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
const detail = (id) => {
  const m = matches.find((x) => x.id === +id) || matches[0]
  return {
    ...m,
    players: players.slice(0, 10).map((p, i) => ({
      steamId: p.steamId,
      userId: String(p.id),
      displayName: p.displayName,
      team: i < 5 ? 'team1' : 'team2',
      kills: 24 - i,
      deaths: 12 + (i % 5),
      assists: 3 + (i % 4),
      headshots: 10 - (i % 6),
      mvps: 4 - (i % 4),
      score: 60 - i * 3,
      kdr: +((24 - i) / (12 + (i % 5))).toFixed(2),
    })),
  }
}
const profile = (id) => {
  const p = players.find((x) => x.id === +id) || players[0]
  return {
    ...p,
    role: 'player',
    createdAt: '2026-04-01T00:00:00Z',
    stats: {
      ...p.stats,
      matchesPlayed: p.stats.wins + p.stats.losses,
      kills: 1210,
      deaths: 760,
      assists: 300,
      hsPercent: 48.5,
    },
  }
}
const elo = Array.from({ length: 20 }, (_, i) => ({
  matchId: 80 + i,
  eloAfter: 1800 + Math.round(Math.sin(i / 2) * 60) + i * 17,
  change: i % 3 ? 22 : -18,
  result: i % 3 ? 'win' : 'loss',
  timestamp: new Date(now - (20 - i) * day).toISOString(),
}))
const pm = matches.slice(0, 10).map((m, i) => ({
  matchId: m.id,
  game: 'cs2',
  map: m.map,
  team1Score: m.team1Score,
  team2Score: m.team2Score,
  winner: m.winner,
  playedAt: m.playedAt,
  yourStats: { team: 'team1', kills: 18 + (i % 7), deaths: 12 + (i % 5), assists: 4 },
}))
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
})
const loadout = {
  skins: [
    sk(3, 61, 653),
    sk(3, 16, 309),
    sk(3, 9, 344),
    sk(3, 507, 568),
    sk(3, 5032, 10010),
    sk(2, 7, 180),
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
  if ((m = p.match(/^\/players\/(\d+)\/elo-history$/))) return { history: elo }
  if ((m = p.match(/^\/players\/(\d+)\/matches$/))) return { data: pm, meta: meta(pm.length, 10) }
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

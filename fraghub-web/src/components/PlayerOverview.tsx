import { useCallback, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { EloChart } from './EloChart'
import { LevelBadge } from './LevelBadge'
import { PlayerAvatar } from './PlayerAvatar'
import { tierOf } from './levels'
import { RESULT, fmt, mapName, plural, shortDate, signed } from './stats'
import { LoadingSpinner } from './ui'
import { useFetch } from '@/hooks/useFetch'
import { playerService } from '@/services/playerService'
import type { MatchResult, Player, PlayerStats } from '@/types/player'
import styles from './PlayerOverview.module.css'

const PAGE_SIZE = 10

function ResultChip({ result }: { result: MatchResult }) {
  return (
    <span className={`${styles.chip} ${styles[result]}`} title={RESULT[result].label}>
      {RESULT[result].short}
      <span className={styles.srOnly}> ({RESULT[result].label})</span>
    </span>
  )
}

/** Rating: verde acima de 1,10, vermelho abaixo de 0,90 (1,00 = jogador médio). */
function ratingClass(r: number | null) {
  if (r == null) return ''
  return r >= 1.1 ? styles.good : r < 0.9 ? styles.bad : ''
}

const STREAK = {
  win: ['vitória seguida', 'vitórias seguidas'],
  loss: ['derrota seguida', 'derrotas seguidas'],
  draw: ['empate seguido', 'empates seguidos'],
}

function streakText(s: PlayerStats['streak']) {
  return s ? `${s.count} ${STREAK[s.result][s.count > 1 ? 1 : 0]}` : null
}

function Header({ player, stats, nameSlot }: { player: Player; stats?: PlayerStats; nameSlot?: ReactNode }) {
  const info = player.levelInfo
  const tier = tierOf(player.level)
  const pct =
    info && info.next != null ? Math.round(((player.elo - info.min) / (info.next - info.min)) * 100) : 100
  return (
    <header className={styles.header} style={{ '--tier': tier.color } as React.CSSProperties}>
      <PlayerAvatar avatarUrl={player.avatarUrl} name={player.name} size={88} />
      <div className={styles.identity}>
        {nameSlot ?? <h1 className={styles.name}>{player.name}</h1>}
        {stats && stats.matchesPlayed > 0 && (
          <div className={styles.form}>
            <span className={styles.formChips} aria-label="Últimas partidas, da mais recente">
              {stats.form.map((r, i) => (
                <ResultChip key={i} result={r} />
              ))}
            </span>
            <span className={styles.streak}>{streakText(stats.streak)}</span>
          </div>
        )}
      </div>
      <div className={styles.rank}>
        <LevelBadge level={player.level} size="lg" />
        <div className={styles.rankText}>
          <p className={styles.tier}>
            Nível {player.level} · {info?.tier ?? tier.name}
          </p>
          <p className={styles.elo}>
            {player.elo}
            <span> ELO</span>
          </p>
          {info && (
            <div className={styles.progress}>
              <div
                className={styles.bar}
                role="progressbar"
                aria-valuemin={info.min}
                aria-valuemax={info.next ?? player.elo}
                aria-valuenow={player.elo}
                aria-label="Progresso até o próximo nível"
              >
                <span style={{ width: `${Math.max(3, Math.min(100, pct))}%` }} />
              </div>
              <p className={styles.next}>
                {info.next != null
                  ? `${info.next - player.elo} para o nível ${player.level + 1}`
                  : 'Nível máximo'}
              </p>
            </div>
          )}
        </div>
      </div>
    </header>
  )
}

function StatStrip({ s }: { s: PlayerStats }) {
  const cells: Array<{ label: string; value: string; sub: string; cls?: string }> = [
    { label: 'Rating', value: fmt(s.rating, 2), sub: '1,00 = média', cls: ratingClass(s.rating) },
    { label: 'K/D', value: fmt(s.kdr, 2), sub: `${fmt(s.kpr, 2)} kills/rodada` },
    { label: 'ADR', value: fmt(s.adr, 1), sub: 'dano por rodada' },
    { label: 'HS%', value: `${fmt(s.hsPercent, 1)}%`, sub: `${s.headshots} headshots` },
    { label: 'Vitórias', value: `${fmt(s.winRate, 1)}%`, sub: `${s.wins}V ${s.losses}D${s.draws ? ` ${s.draws}E` : ''}` },
    { label: 'Partidas', value: String(s.matchesPlayed), sub: plural(s.rounds, 'rodada', 'rodadas') },
  ]
  return (
    <dl className={styles.strip}>
      {cells.map((c) => (
        <div key={c.label} className={styles.cell}>
          <dt>{c.label}</dt>
          <dd className={`${styles.value} ${c.cls ?? ''}`}>{c.value}</dd>
          <dd className={styles.sub}>{c.sub}</dd>
        </div>
      ))}
    </dl>
  )
}

function Highlights({ s }: { s: PlayerStats }) {
  const items: Array<[string, number | null]> = [
    ['Rodadas com 2 kills', s.multiKills.k2],
    ['Rodadas com 3 kills', s.multiKills.k3],
    ['Rodadas com 4 kills', s.multiKills.k4],
    ['ACE (5 kills)', s.multiKills.k5],
    ['Clutch 1v1 vencido', s.clutches.v1],
    ['Clutch 1v2 vencido', s.clutches.v2],
    ['Dano de utilitária', s.utilityDamage],
    ['Inimigos cegados', s.enemiesFlashed],
    ['MVPs', s.mvps],
  ]
  const hasDetail = items.slice(0, 8).some(([, v]) => v != null)
  return (
    <section className={styles.panel} aria-labelledby="destaques">
      <h2 id="destaques" className={styles.h2}>
        Destaques
      </h2>
      <dl className={styles.facts}>
        {items
          .filter(([, v]) => v != null)
          .map(([label, v]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{fmt(v)}</dd>
            </div>
          ))}
      </dl>
      {!hasDetail && (
        <p className={styles.note}>
          Multi-kills, clutches e utilitária aparecem a partir das próximas partidas: as já jogadas foram gravadas antes
          de o portal guardar esses números.
        </p>
      )}
    </section>
  )
}

function Maps({ maps }: { maps: PlayerStats['maps'] }) {
  return (
    <section className={styles.panel} aria-labelledby="mapas">
      <h2 id="mapas" className={styles.h2}>
        Por mapa
      </h2>
      <div className={styles.tableWrap}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th scope="col">Mapa</th>
              <th scope="col" className={styles.num}>
                Partidas
              </th>
              <th scope="col">Vitórias</th>
              <th scope="col" className={styles.num}>
                K/D
              </th>
              <th scope="col" className={styles.num}>
                ADR
              </th>
            </tr>
          </thead>
          <tbody>
            {maps.map((m) => (
              <tr key={m.map}>
                <th scope="row" className={styles.mapCell}>
                  {mapName(m.map)}
                </th>
                <td className={styles.num}>{m.matches}</td>
                <td>
                  <span className={styles.winBar}>
                    <span className={styles.winTrack}>
                      <span style={{ width: `${m.winRate}%` }} />
                    </span>
                    <span className={styles.num}>{fmt(m.winRate)}%</span>
                  </span>
                </td>
                <td className={styles.num}>{fmt(m.kdr, 2)}</td>
                <td className={styles.num}>{fmt(m.adr, 1)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}

function RecentMatches({ playerId, total }: { playerId: string; total: number }) {
  const [page, setPage] = useState(1)
  const load = useCallback(() => playerService.getPlayerMatches(playerId, page, PAGE_SIZE), [playerId, page])
  const { data, error, loading } = useFetch(`${playerId}:${page}`, load)
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  return (
    <section className={styles.panel} aria-labelledby="partidas" aria-busy={loading}>
      <h2 id="partidas" className={styles.h2}>
        Últimas partidas
      </h2>
      {error ? (
        <p className={styles.note} role="alert">
          Não foi possível carregar as partidas. Recarregue a página para tentar de novo.
        </p>
      ) : !data ? (
        <LoadingSpinner />
      ) : (
        <div className={styles.tableWrap}>
          <table className={`${styles.table} ${styles.matches}`}>
            <thead>
              <tr>
                <th scope="col">
                  <span className={styles.srOnly}>Resultado</span>
                </th>
                <th scope="col">Mapa</th>
                <th scope="col" className={styles.num}>
                  Placar
                </th>
                <th scope="col" className={styles.num}>
                  K-D-A
                </th>
                <th scope="col" className={styles.num}>
                  ADR
                </th>
                <th scope="col" className={styles.num}>
                  Rating
                </th>
                <th scope="col" className={styles.num}>
                  ELO
                </th>
              </tr>
            </thead>
            <tbody>
              {data.data.map((m) => (
                <tr key={m.matchId}>
                  <td>
                    <ResultChip result={m.result} />
                  </td>
                  <th scope="row" className={styles.mapCell}>
                    <Link to={`/matches/${m.matchId}`} className={styles.rowLink}>
                      {mapName(m.map)}
                    </Link>
                    <span className={styles.date}>{shortDate(m.playedAt)}</span>
                  </th>
                  <td className={styles.num}>
                    {m.score.own}:{m.score.opp}
                  </td>
                  <td className={styles.num}>
                    {m.kills}-{m.deaths}-{m.assists}
                  </td>
                  <td className={styles.num}>{fmt(m.adr, 1)}</td>
                  <td className={`${styles.num} ${ratingClass(m.rating)}`}>{fmt(m.rating, 2)}</td>
                  <td
                    className={`${styles.num} ${
                      m.eloChange == null ? '' : m.eloChange > 0 ? styles.good : styles.bad
                    }`}
                  >
                    {signed(m.eloChange)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {totalPages > 1 && (
        <nav className={styles.pager} aria-label="Páginas de partidas">
          <button type="button" onClick={() => setPage((p) => p - 1)} disabled={page <= 1 || loading}>
            Mais recentes
          </button>
          <span>
            {page} de {totalPages}
          </span>
          <button type="button" onClick={() => setPage((p) => p + 1)} disabled={page >= totalPages || loading}>
            Mais antigas
          </button>
        </nav>
      )}
    </section>
  )
}

/** Perfil de jogador: cabeçalho com nível e ELO, médias, gráfico, destaques, últimas partidas e mapas. */
export function PlayerOverview({ player, nameSlot }: { player: Player; nameSlot?: ReactNode }) {
  const loadStats = useCallback(() => playerService.getPlayerStats(player.id), [player.id])
  const loadElo = useCallback(() => playerService.getEloHistory(player.id), [player.id])
  const stats = useFetch(player.id, loadStats)
  const elo = useFetch(player.id, loadElo)
  const s = stats.data

  return (
    <div className={styles.overview}>
      <Header player={player} stats={s} nameSlot={nameSlot} />
      {stats.loading ? (
        <div className={styles.state}>
          <LoadingSpinner size="lg" />
          <p>Carregando estatísticas…</p>
        </div>
      ) : stats.error || !s ? (
        <p className={styles.state} role="alert">
          Não foi possível carregar as estatísticas. Recarregue a página para tentar de novo.
        </p>
      ) : s.matchesPlayed === 0 ? (
        <section className={`${styles.panel} ${styles.empty}`}>
          <h2 className={styles.h2}>Nenhuma partida ainda</h2>
          <p>
            As estatísticas aparecem aqui quando o primeiro mapa terminar no servidor: K/D, ADR, rating, evolução do ELO
            e desempenho por mapa.
          </p>
          <Link to="/matches" className={styles.cta}>
            Ver partidas recentes
          </Link>
        </section>
      ) : (
        <>
          <StatStrip s={s} />
          <div className={styles.split}>
            <section className={styles.panel} aria-labelledby="elo">
              <h2 id="elo" className={styles.h2}>
                Evolução do ELO
              </h2>
              {elo.data ? (
                <EloChart data={elo.data} />
              ) : elo.error ? (
                <p className={styles.note}>Não foi possível carregar o histórico de ELO.</p>
              ) : (
                <LoadingSpinner />
              )}
            </section>
            <Highlights s={s} />
          </div>
          <RecentMatches playerId={player.id} total={s.matchesPlayed} />
          <Maps maps={s.maps} />
        </>
      )}
    </div>
  )
}

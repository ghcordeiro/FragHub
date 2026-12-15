import { useCallback, useEffect } from 'react'
import { Link, useParams } from 'react-router-dom'
import { PlayerAvatar } from '@/components/PlayerAvatar'
import { fmt, mapName, plural, signed } from '@/components/stats'
import { LoadingSpinner } from '@/components/ui'
import { useFetch } from '@/hooks/useFetch'
import { matchService } from '@/services/matchService'
import type { MatchDetail, MatchPlayer } from '@/types/match'
import styles from './MatchDetailPage.module.css'

type Team = 'team1' | 'team2'
const TEAM_LABEL: Record<Team, string> = { team1: 'Time 1', team2: 'Time 2' }

function duration(seconds: number | null) {
  if (!seconds) return null
  return `${Math.floor(seconds / 60)} min`
}

/** Rating: verde acima de 1,10, vermelho abaixo de 0,90 (1,00 = jogador médio). */
const ratingClass = (r: number | null) => (r == null ? '' : r >= 1.1 ? styles.good : r < 0.9 ? styles.bad : '')

/** Bloco da rodada: 1º tempo 1–12, 2º tempo 13–24, prorrogações de 6 em 6. */
function phaseOf(round: number) {
  if (round <= 12) return '1º tempo'
  if (round <= 24) return '2º tempo'
  return `Prorrogação ${Math.floor((round - 25) / 6) + 1}`
}

function Timeline({ rounds }: { rounds: Team[] }) {
  const phases: Array<{ name: string; items: Array<{ n: number; w: Team }> }> = []
  rounds.forEach((w, i) => {
    const name = phaseOf(i + 1)
    if (phases[phases.length - 1]?.name !== name) phases.push({ name, items: [] })
    phases[phases.length - 1].items.push({ n: i + 1, w })
  })
  return (
    <div className={styles.timeline}>
      {phases.map((p) => (
        <div key={p.name} className={styles.phase}>
          <p className={styles.phaseName}>{p.name}</p>
          <ol className={styles.rounds}>
            {p.items.map((r) => (
              <li key={r.n} className={styles[r.w]} title={`Rodada ${r.n}: ${TEAM_LABEL[r.w]}`}>
                <span className={styles.srOnly}>
                  Rodada {r.n}: {TEAM_LABEL[r.w]}
                </span>
              </li>
            ))}
          </ol>
        </div>
      ))}
    </div>
  )
}

function TeamTable({ team, players, score, won }: { team: Team; players: MatchPlayer[]; score: number; won: boolean }) {
  const sorted = [...players].sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0) || b.kills - a.kills)
  return (
    <section className={styles.team} aria-labelledby={`${team}-title`}>
      <h2 id={`${team}-title`} className={`${styles.teamTitle} ${styles[team]}`}>
        <span className={styles.swatch} aria-hidden="true" />
        {TEAM_LABEL[team]}
        <span className={styles.teamScore}>{score}</span>
        {won && <span className={styles.winTag}>Vitória</span>}
      </h2>
      <div className={styles.tableWrap}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th scope="col">Jogador</th>
              <th scope="col" className={styles.num} title="Kills">K</th>
              <th scope="col" className={styles.num} title="Mortes">D</th>
              <th scope="col" className={styles.num} title="Assistências">A</th>
              <th scope="col" className={styles.num} title="Kills menos mortes">+/-</th>
              <th scope="col" className={styles.num} title="Dano por rodada">ADR</th>
              <th scope="col" className={styles.num}>HS%</th>
              <th scope="col" className={styles.num} title="Rating FragHub (1,00 = média)">Rating</th>
              <th scope="col" className={styles.num}>MVP</th>
              <th scope="col" className={styles.num} title="Variação de ELO">ELO</th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((p) => {
              const name = p.displayName ?? p.steamId ?? 'Jogador'
              return (
                <tr key={p.steamId ?? name}>
                  <th scope="row">
                    <span className={styles.player}>
                      <PlayerAvatar avatarUrl={p.avatarUrl} name={name} size={28} />
                      {p.userId ? (
                        <Link to={`/players/${p.userId}`} className={styles.playerLink}>
                          {name}
                        </Link>
                      ) : (
                        <span>{name}</span>
                      )}
                    </span>
                  </th>
                  <td className={styles.num}>{p.kills}</td>
                  <td className={styles.num}>{p.deaths}</td>
                  <td className={styles.num}>{p.assists}</td>
                  <td className={`${styles.num} ${p.plusMinus > 0 ? styles.good : p.plusMinus < 0 ? styles.bad : ''}`}>
                    {signed(p.plusMinus)}
                  </td>
                  <td className={styles.num}>{fmt(p.adr, 1)}</td>
                  <td className={styles.num}>{fmt(p.hsPercent)}%</td>
                  <td className={`${styles.num} ${ratingClass(p.rating)}`}>{fmt(p.rating, 2)}</td>
                  <td className={styles.num}>{p.mvps}</td>
                  <td
                    className={`${styles.num} ${p.eloChange == null ? '' : p.eloChange > 0 ? styles.good : styles.bad}`}
                    title={p.eloAfter != null ? `ELO depois: ${p.eloAfter}` : undefined}
                  >
                    {signed(p.eloChange)}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </section>
  )
}

export function MatchDetailPage() {
  const { id = '' } = useParams<{ id: string }>()
  const load = useCallback(() => matchService.getMatch(id), [id])
  const { data: match, error, loading } = useFetch<MatchDetail>(id || null, load)

  useEffect(() => {
    if (match) document.title = `${mapName(match.map)} ${match.team1Score}:${match.team2Score} — FragHub`
  }, [match])

  if (loading) {
    return (
      <div className={styles.state}>
        <LoadingSpinner size="lg" />
        <p>Carregando partida…</p>
      </div>
    )
  }
  if (error || !match) {
    return (
      <div className={styles.state}>
        <h1 className={styles.stateTitle}>Partida não encontrada</h1>
        <Link to="/matches" className={styles.stateLink}>
          Ver todas as partidas
        </Link>
      </div>
    )
  }

  const by = (t: Team) => match.players.filter((p) => p.team === t)
  const when = new Date(match.playedAt).toLocaleString('pt-BR', { dateStyle: 'medium', timeStyle: 'short' })
  const meta = [when, duration(match.durationSeconds), plural(match.rounds, 'rodada', 'rodadas'), match.game.toUpperCase()].filter(Boolean)

  return (
    <div className={styles.page}>
      <Link to="/matches" className={styles.back}>
        <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
          <path d="M10 3 5 8l5 5" fill="none" stroke="currentColor" strokeWidth="1.75" />
        </svg>
        Partidas
      </Link>

      <header className={styles.header}>
        <div>
          <h1 className={styles.map}>{mapName(match.map)}</h1>
          <p className={styles.meta}>{meta.join(' · ')}</p>
        </div>
        <p className={styles.score} aria-label={`Placar: Time 1 ${match.team1Score}, Time 2 ${match.team2Score}`}>
          <span className={`${styles.side} ${styles.team1} ${match.winner === 'team1' ? styles.won : ''}`}>
            <small>Time 1</small>
            {match.team1Score}
          </span>
          <span className={styles.colon} aria-hidden="true">
            :
          </span>
          <span className={`${styles.side} ${styles.team2} ${match.winner === 'team2' ? styles.won : ''}`}>
            <small>Time 2</small>
            {match.team2Score}
          </span>
        </p>
      </header>

      <section className={styles.panel} aria-labelledby="rodadas">
        <h2 id="rodadas" className={styles.h2}>
          Rodadas
        </h2>
        {match.roundHistory ? (
          <Timeline rounds={match.roundHistory} />
        ) : (
          <p className={styles.note}>
            Sequência de rodadas indisponível: esta partida foi gravada antes de o portal guardar quem venceu cada rodada.
          </p>
        )}
      </section>

      {(['team1', 'team2'] as const).map((t) => (
        <TeamTable
          key={t}
          team={t}
          players={by(t)}
          score={t === 'team1' ? match.team1Score : match.team2Score}
          won={match.winner === t}
        />
      ))}
      <p className={styles.note}>
        Rating FragHub: kills, sobrevivência e dano por rodada contra um jogador médio (1,00). "—" = número que esta
        partida não registrou.
      </p>
    </div>
  )
}

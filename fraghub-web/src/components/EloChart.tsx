import type { EloHistoryEntry } from '@/services/playerService'
import { mapName, signed } from './stats'
import styles from './EloChart.module.css'

interface EloChartProps {
  data: EloHistoryEntry[]
}

const W = 600
const H = 200

/** Evolução do ELO: linha em SVG, um ponto por partida (verde vitória, vermelho derrota), mais recente à direita. */
export function EloChart({ data }: EloChartProps) {
  if (!data.length) {
    return <p className={styles.empty}>O gráfico aparece depois da primeira partida valendo ELO.</p>
  }
  const values = [data[0].eloAfter - data[0].change, ...data.map((d) => d.eloAfter)]
  const lo = Math.min(...values)
  const hi = Math.max(...values)
  const pad = Math.max(10, (hi - lo) * 0.15)
  const min = Math.floor(lo - pad)
  const max = Math.ceil(hi + pad)
  const x = (i: number) => (i / (values.length - 1)) * W
  const y = (v: number) => H - ((v - min) / (max - min)) * H
  const line = values.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('')
  const first = values[0]
  const last = values[values.length - 1]
  const net = last - first

  return (
    <figure className={styles.figure}>
      <div className={styles.chart}>
        <div className={styles.axis} aria-hidden="true">
          <span>{max}</span>
          <span>{Math.round((max + min) / 2)}</span>
          <span>{min}</span>
        </div>
        <div className={styles.plot}>
          <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
            <line x1="0" x2={W} y1={y(first)} y2={y(first)} className={styles.baseline} />
            <path d={`${line}L${W},${H}L0,${H}Z`} className={styles.area} />
            <path d={line} className={styles.line} />
          </svg>
          {data.map((d, i) => (
            <span
              key={`${d.matchId}-${i}`}
              className={`${styles.dot} ${d.result === 'win' ? styles.win : styles.loss}`}
              style={{ left: `${(x(i + 1) / W) * 100}%`, top: `${(y(d.eloAfter) / H) * 100}%` }}
              title={`${d.map ? `${mapName(d.map)} · ` : ''}${signed(d.change)}${
                d.base != null ? ` (time ${signed(d.base)}, desempenho ${signed(d.performance)})` : ''
              } → ${d.eloAfter}`}
            />
          ))}
        </div>
      </div>
      <figcaption className={styles.caption}>
        {data.length === 1 ? 'Última partida' : `Últimas ${data.length} partidas`}: de {first} para {last} ({signed(net)})
      </figcaption>
    </figure>
  )
}

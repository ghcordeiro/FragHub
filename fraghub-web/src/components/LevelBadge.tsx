import { tierOf } from './levels'
import styles from './LevelBadge.module.css'

interface LevelBadgeProps {
  level: number
  size?: 'sm' | 'md' | 'lg'
}

/** Hexágono com o número do nível, na cor da faixa. */
export function LevelBadge({ level, size = 'md' }: LevelBadgeProps) {
  const clamped = Math.max(1, Math.min(10, level || 1))
  const tier = tierOf(clamped)
  return (
    <span
      className={`${styles.badge} ${styles[size]}`}
      style={{ '--tier': tier.color } as React.CSSProperties}
      role="img"
      aria-label={`Nível ${clamped}, ${tier.name}`}
      title={`Nível ${clamped} · ${tier.name}`}
    >
      {clamped}
    </span>
  )
}

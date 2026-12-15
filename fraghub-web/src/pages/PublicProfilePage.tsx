import { useCallback, useEffect } from 'react'
import { Link, useParams } from 'react-router-dom'
import { PlayerOverview } from '@/components/PlayerOverview'
import { LoadingSpinner } from '@/components/ui'
import { useFetch } from '@/hooks/useFetch'
import { playerService } from '@/services/playerService'
import styles from './PublicProfilePage.module.css'

export function PublicProfilePage() {
  const { id = '' } = useParams<{ id: string }>()
  const load = useCallback(() => playerService.getPlayer(id), [id])
  const { data: player, error, loading } = useFetch(id || null, load)

  useEffect(() => {
    if (player) document.title = `${player.name} — FragHub`
  }, [player])

  if (loading) {
    return (
      <div className={styles.state}>
        <LoadingSpinner size="lg" />
        <p>Carregando perfil…</p>
      </div>
    )
  }

  if (error || !player) {
    return (
      <div className={styles.state}>
        <h1 className={styles.errorTitle}>Jogador não encontrado</h1>
        <p>O link pode estar errado ou a conta foi removida.</p>
        <Link to="/leaderboard" className={styles.back}>
          Ver o ranking
        </Link>
      </div>
    )
  }

  return (
    <div className={styles.page}>
      <PlayerOverview player={player} />
    </div>
  )
}

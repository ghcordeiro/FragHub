import { useCallback, useEffect, useState } from 'react'
import { Button, ErrorAlert } from '@/components/ui'
import { gameNightService, type GameNightStatus } from '@/services/gameNightService'
import type { ApiError } from '@/types/auth'
import styles from './GameNightPage.module.css'

const POLL_MS = 10_000

function rotulo(s: GameNightStatus): string {
  if (s.estado === 'online') return `Online · ${s.jogadores} jogando${s.mapa ? ` · ${s.mapa}` : ''}`
  if (s.estado === 'ligando') return 'Ligando… (2 a 5 min)'
  if (s.estado === 'desligando') return 'Desligando…'
  if (s.estado === 'desligado') return 'Desligado'
  return s.estado
}

export function GameNightPage() {
  const [status, setStatus] = useState<GameNightStatus | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)

  const load = useCallback(async () => {
    try {
      setStatus(await gameNightService.status())
      setError(null)
    } catch (e) {
      setError((e as ApiError).error ?? 'Não deu para ler o estado do servidor')
    }
  }, [])

  useEffect(() => {
    void load()
    const t = setInterval(() => void load(), POLL_MS)
    return () => clearInterval(t)
  }, [load])

  const act = async (fn: () => Promise<GameNightStatus>) => {
    setBusy(true)
    try {
      setStatus(await fn())
      setError(null)
    } catch (e) {
      setError((e as ApiError).error ?? 'Falhou')
    } finally {
      setBusy(false)
    }
  }

  const copy = async () => {
    if (!status) return
    await navigator.clipboard.writeText(status.connect)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <main className={styles.page}>
      <h1 className={styles.title}>Noite de jogo</h1>
      {error && <ErrorAlert>{error}</ErrorAlert>}
      {status && (
        <section className={styles.card} aria-live="polite">
          <div className={styles.estado}>{rotulo(status)}</div>
          {status.ligadoPor && <div className={styles.muted}>Ligado por {status.ligadoPor}</div>}
          <div className={styles.muted}>
            Hoje: {status.usoHojeMin} de {status.tetoMin} min. Desliga sozinho depois de 30 min sem
            ninguém jogando.
          </div>
          <div className={styles.connect}>
            <code>{status.connect}</code>
            <Button variant="ghost" size="sm" onClick={() => void copy()}>
              {copied ? 'Copiado' : 'Copiar'}
            </Button>
          </div>
          {!status.connect.includes('password') && (
            <div className={styles.muted}>Entre na sua conta para ver a senha.</div>
          )}
          {status.podeControlar && (
            <div className={styles.actions}>
              <Button
                onClick={() => void act(gameNightService.ligar)}
                isLoading={busy}
                disabled={status.estado !== 'desligado'}
              >
                Ligar
              </Button>
              <Button
                variant="danger"
                onClick={() => void act(gameNightService.desligar)}
                isLoading={busy}
                disabled={status.estado === 'desligado' || status.estado === 'desligando'}
              >
                Desligar
              </Button>
            </div>
          )}
        </section>
      )}
    </main>
  )
}

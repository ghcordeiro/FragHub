import { useEffect, useState } from 'react'

/**
 * Busca quando `key` muda (null = não busca). `load` deve ser estável (useCallback com as mesmas deps da key).
 * loading = ainda sem resposta para a key atual; resposta de key antiga é descartada.
 */
export function useFetch<T>(key: string | null, load: () => Promise<T>) {
  const [res, setRes] = useState<{ key: string; data?: T; error?: unknown } | null>(null)
  useEffect(() => {
    if (key === null) return
    let alive = true
    load().then(
      (data) => alive && setRes({ key, data }),
      (error: unknown) => alive && setRes({ key, error: error ?? true }),
    )
    return () => {
      alive = false
    }
  }, [key, load])
  const current = res?.key === key ? res : null
  return { data: current?.data, error: current?.error, loading: key !== null && !current }
}

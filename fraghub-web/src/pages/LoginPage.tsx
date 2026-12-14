import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams, Link } from 'react-router-dom'
import { useSessionStore } from '@/store'
import { AUTH_BASE_URL, httpClient } from '@/services/http'
import type { AuthResponse } from '@/types/auth'
import { InputField, ErrorAlert, Button } from '@/components/ui'
import styles from './LoginPage.module.css'

export function LoginPage() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const setSession = useSessionStore((state) => state.setSession)

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const oauthError = searchParams.get('error')
    if (!oauthError) return
    const messages: Record<string, string> = {
      steam_oauth_state: 'Falha de segurança ao validar login da Steam. Tente novamente.',
      steam_invalid: 'Resposta inválida da Steam.',
      steam_unavailable: 'Steam indisponível no momento. Tente novamente em instantes.',
      steam_oauth_failed: 'Não foi possível concluir o login com Steam.',
      oauth_state: 'Falha de segurança no login social. Tente novamente.',
      oauth_account_conflict: 'Conta social já vinculada a outro usuário.',
      oauth_failed: 'Não foi possível concluir o login social.',
      google_disabled: 'Login com Google ainda não está ligado neste servidor. Entre com a Steam.',
    }
    setError(messages[oauthError] ?? 'Não foi possível concluir o login social.')
  }, [searchParams])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setIsLoading(true)

    try {
      const response = await httpClient.post<AuthResponse>('/auth/login', { email, password })
      setSession(response.accessToken, response.user)
      const redirect = searchParams.get('redirect') || '/'
      navigate(redirect)
    } catch (err: unknown) {
      const apiErr = err as { statusCode?: number }
      setError(apiErr.statusCode === 401 ? 'Email ou senha incorretos' : 'Não foi possível conectar ao servidor')
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <div className={styles.page}>
      <div className={styles.card}>
        <h1 className={styles.title}>Entrar</h1>

        {error && <ErrorAlert>{error}</ErrorAlert>}

        <form className={styles.form} onSubmit={handleSubmit} noValidate>
          <InputField
            id="email"
            label="Email"
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <InputField
            id="password"
            label="Senha"
            type="password"
            required
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <Button type="submit" variant="primary" size="md" isLoading={isLoading} className={styles.submitBtn}>
            {isLoading ? 'Entrando…' : 'Entrar'}
          </Button>
        </form>

        <div className={styles.divider}>ou</div>

        <a
          href={`${AUTH_BASE_URL}/google`}
          className={styles.googleBtn}
        >
          Entrar com Google
        </a>
        <a
          href={`${AUTH_BASE_URL}/steam/login`}
          className={styles.steamBtn}
        >
          Entrar com Steam
        </a>

        <p className={styles.footer}>
          Não tem uma conta?{' '}
          <Link to="/register" className={styles.link}>
            Criar conta
          </Link>
        </p>
      </div>
    </div>
  )
}

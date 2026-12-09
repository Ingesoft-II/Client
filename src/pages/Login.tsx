import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { es } from '../i18n/es'
import type { AuthApi } from '../api/auth'
import type { GoogleAuthResponse } from '../api/types'

const DEV_LOGIN = import.meta.env.VITE_DEV_LOGIN === 'true'
const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID

export interface LoginProps {
  authApi: AuthApi
}

export function Login({ authApi }: LoginProps) {
  const navigate = useNavigate()
  const [devEmail, setDevEmail] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleDevLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!devEmail.trim()) return

    setLoading(true)
    setError(null)
    try {
      const response: GoogleAuthResponse = await authApi.google({
        idToken: `dev:${devEmail.trim()}`
      })
      sessionStorage.setItem('kp.challengeId', response.challengeId)
      sessionStorage.setItem('kp.email', devEmail.trim())
      navigate('/2fa')
    } catch (err) {
      setError(err instanceof Error ? err.message : es.errors.unknown)
    } finally {
      setLoading(false)
    }
  }

  const handleGoogleLogin = () => {
    // TODO: 
    if (!GOOGLE_CLIENT_ID) {
      setError('Google Client ID no configurado. Usa el modo desarrollo.')
      return
    }
    // TODO:
    alert('Google Identity Services no implementado aún (H8.3)')
  }

  return (
    <div className="page login-page">
      <h1>{es.login.title}</h1>
      <p>{es.login.hint}</p>

      <button
        onClick={handleGoogleLogin}
        disabled={loading}
        className="btn-google"
      >
        {es.login.googleButton}
      </button>

      {DEV_LOGIN && (
        <form onSubmit={handleDevLogin} className="dev-login-form">
          <label>
            {es.login.devEmailLabel}
            <input
              type="email"
              value={devEmail}
              onChange={(e) => setDevEmail(e.target.value)}
              placeholder={es.login.devEmailPlaceholder}
              disabled={loading}
              required
            />
          </label>
          <button type="submit" disabled={loading || !devEmail.trim()}>
            {loading ? '…' : es.login.devButton}
          </button>
        </form>
      )}

      {error && (
        <div className="error-message" role="alert">
          {error}
        </div>
      )}
    </div>
  )
}
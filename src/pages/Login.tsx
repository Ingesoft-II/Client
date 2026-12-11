import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { es } from '../i18n/es'
import type { AuthApi } from '../api/auth'
import type { GoogleAuthResponse } from '../api/types'
import { renderGoogleButton } from '../auth/googleAuth'
import { getGoogleClientId, isDevLoginEnabled } from '../config/runtime'

export interface LoginProps {
  authApi: AuthApi
}

export function Login({ authApi }: LoginProps) {
  const navigate = useNavigate()
  const [devEmail, setDevEmail] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const googleButtonRef = useRef<HTMLDivElement>(null)

  const startChallenge = useCallback(
    async (idToken: string, email?: string) => {
      setLoading(true)
      setError(null)
      try {
        const response: GoogleAuthResponse = await authApi.google({ idToken })
        sessionStorage.setItem('kp.challengeId', response.challengeId)
        sessionStorage.setItem('kp.expiresInSec', String(response.expiresInSec))
        if (email) sessionStorage.setItem('kp.email', email)
        navigate('/2fa')
      } catch (err) {
        setError(err instanceof Error ? err.message : es.errors.unknown)
      } finally {
        setLoading(false)
      }
    },
    [authApi, navigate]
  )

  const handleDevLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!devEmail.trim()) return
    await startChallenge(`dev:${devEmail.trim()}`, devEmail.trim())
  }

  const DEV_LOGIN = isDevLoginEnabled()
  const GOOGLE_CLIENT_ID = getGoogleClientId()

  useEffect(() => {
    if (!GOOGLE_CLIENT_ID || !googleButtonRef.current) return
    let cancelled = false
    void renderGoogleButton(googleButtonRef.current, {
      clientId: GOOGLE_CLIENT_ID,
      onCredential: (credential) => {
        if (cancelled) return
        void startChallenge(credential)
      },
      onError: (message) => {
        if (!cancelled) setError(message)
      }
    }).catch(() => {
      if (!cancelled) setError(es.login.googleLoadFailed)
    })
    return () => {
      cancelled = true
    }
  }, [startChallenge, GOOGLE_CLIENT_ID])

  return (
    <div className="page login-page">
      <h1>{es.login.title}</h1>
      <p>{es.login.hint}</p>

      {GOOGLE_CLIENT_ID ? (
        <div ref={googleButtonRef} data-testid="google-button" />
      ) : (
        <button type="button" disabled className="btn-google" aria-disabled="true">
          {es.login.googleButton}
        </button>
      )}
      {!GOOGLE_CLIENT_ID && (
        <p className="error-message" role="status">
          {es.login.googleNotConfigured}
        </p>
      )}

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
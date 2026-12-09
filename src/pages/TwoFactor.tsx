import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { es } from '../i18n/es'
import { useAuth } from '../auth/useAuth'
import type { AuthApi } from '../api/auth'

export interface TwoFactorProps {
  authApi: AuthApi
}

export function TwoFactor({ authApi }: TwoFactorProps) {
  const navigate = useNavigate()
  const { signIn } = useAuth()
  const [code, setCode] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [challengeId, setChallengeId] = useState<string | null>(null)
  const [email, setEmail] = useState<string | null>(null)

  useEffect(() => {
    const storedChallengeId = sessionStorage.getItem('kp.challengeId')
    const storedEmail = sessionStorage.getItem('kp.email')
    if (!storedChallengeId) {
      navigate('/login', { replace: true })
      return
    }
    setChallengeId(storedChallengeId)
    setEmail(storedEmail)
  }, [navigate])

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!challengeId || code.length !== 6) return

    setLoading(true)
    setError(null)
    try {
      const response = await authApi.verify2fa({ challengeId, code })
      signIn({
        accessToken: response.accessToken,
        refreshToken: response.refreshToken,
        player: response.player
      })
      sessionStorage.removeItem('kp.challengeId')
      sessionStorage.removeItem('kp.email')
      navigate('/lobby', { replace: true })
    } catch (err) {
      const status = (err as { status?: number })?.status
      if (status === 401) {
        setError(es.twoFactor.errorInvalid)
      } else if (status === 429) {
        setError(es.twoFactor.errorTooMany)
      } else {
        setError(err instanceof Error ? err.message : es.errors.unknown)
      }
    } finally {
      setLoading(false)
    }
  }

  const handleResend = async () => {
    if (!email) return
    setLoading(true)
    setError(null)
    try {
      const response = await authApi.google({ idToken: `dev:${email}` })
      setChallengeId(response.challengeId)
      sessionStorage.setItem('kp.challengeId', response.challengeId)
    } catch (err) {
      setError(err instanceof Error ? err.message : es.errors.unknown)
    } finally {
      setLoading(false)
    }
  }

  if (!challengeId) {
    return <div>{es.common.loading}</div>
  }

  return (
    <div className="page two-factor-page">
      <h1>{es.twoFactor.title}</h1>
      <p>{es.twoFactor.emailSent} {email}</p>

      <form onSubmit={handleVerify}>
        <label>
          {es.twoFactor.codeLabel}
          <input
            type="text"
            inputMode="numeric"
            pattern="[0-9]{6}"
            maxLength={6}
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
            placeholder={es.twoFactor.codePlaceholder}
            disabled={loading}
            required
          />
        </label>

        {error && (
          <div className="error-message" role="alert">
            {error}
          </div>
        )}

        <div className="form-actions">
          <button type="submit" disabled={loading || code.length !== 6}>
            {loading ? '…' : es.twoFactor.submit}
          </button>
          <button
            type="button"
            onClick={handleResend}
            disabled={loading}
            className="btn-secondary"
          >
            {es.twoFactor.resend}
          </button>
        </div>
      </form>
    </div>
  )
}
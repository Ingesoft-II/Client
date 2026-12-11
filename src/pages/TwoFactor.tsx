import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { es } from '../i18n/es'
import { useAuth } from '../auth/useAuth'
import type { AuthApi } from '../api/auth'
import type { AuthResponse } from '../api/types'

export interface TwoFactorProps {
  authApi: AuthApi
}

interface ChallengeState {
  challengeId: string
  email: string | null
  expiresAtSec: number
}

export function TwoFactor({ authApi }: TwoFactorProps) {
  const navigate = useNavigate()
  const { signIn } = useAuth()
  const [code, setCode] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [challenge, setChallenge] = useState<ChallengeState | null>(null)
  const [secondsLeft, setSecondsLeft] = useState(0)
  const timerRef = useRef<number | null>(null)

  useEffect(() => {
    const storedChallengeId = sessionStorage.getItem('kp.challengeId')
    const storedEmail = sessionStorage.getItem('kp.email')
    const storedExpires = Number(sessionStorage.getItem('kp.expiresInSec') ?? '300')
    if (!storedChallengeId) {
      navigate('/login', { replace: true })
      return
    }
    const expiresAtSec = Number.isFinite(storedExpires) && storedExpires > 0 ? storedExpires : 300
    setChallenge({ challengeId: storedChallengeId, email: storedEmail, expiresAtSec })
    setSecondsLeft(expiresAtSec)
  }, [navigate])

  useEffect(() => {
    if (!challenge) return
    timerRef.current = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          if (timerRef.current) window.clearInterval(timerRef.current)
          return 0
        }
        return prev - 1
      })
    }, 1000)
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current)
    }
  }, [challenge])

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!challenge || code.length !== 6 || loading) return

    setLoading(true)
    setError(null)
    try {
      const response: AuthResponse = await authApi.verify2fa({
        challengeId: challenge.challengeId,
        code
      })
      signIn({
        accessToken: response.accessToken,
        refreshToken: response.refreshToken,
        player: response.player
      })
      sessionStorage.removeItem('kp.challengeId')
      sessionStorage.removeItem('kp.expiresInSec')
      if (challenge.email) sessionStorage.removeItem('kp.email')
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

  const handleResend = useCallback(async () => {
    if (!challenge?.email || loading) return
    setLoading(true)
    setError(null)
    try {
      const response = await authApi.google({ idToken: `dev:${challenge.email}` })
      setChallenge((prev) =>
        prev ? { ...prev, challengeId: response.challengeId, expiresAtSec: response.expiresInSec } : prev
      )
      sessionStorage.setItem('kp.challengeId', response.challengeId)
      sessionStorage.setItem('kp.expiresInSec', String(response.expiresInSec))
      setSecondsLeft(response.expiresInSec)
    } catch (err) {
      setError(err instanceof Error ? err.message : es.errors.unknown)
    } finally {
      setLoading(false)
    }
  }, [authApi, challenge, loading])

  if (!challenge) {
    return <div data-testid="two-factor-loading">{es.common.loading}</div>
  }

  const expired = secondsLeft <= 0
  const minutes = Math.floor(secondsLeft / 60)
  const seconds = String(secondsLeft % 60).padStart(2, '0')

  return (
    <div className="page two-factor-page">
      <h1>{es.twoFactor.title}</h1>
      <p>
        {es.twoFactor.emailSent} <strong>{challenge.email}</strong>
      </p>
      <p aria-live="polite" data-testid="two-factor-countdown">
        {expired
          ? es.twoFactor.expired
          : `${es.twoFactor.expiresAt}: ${minutes}:${seconds}`}
      </p>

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
            disabled={loading || expired}
            required
            autoComplete="one-time-code"
          />
        </label>

        {error && (
          <div className="error-message" role="alert">
            {error}
          </div>
        )}

        <div className="form-actions">
          <button type="submit" disabled={loading || expired || code.length !== 6}>
            {loading ? '…' : es.twoFactor.submit}
          </button>
          <button
            type="button"
            onClick={() => void handleResend()}
            disabled={loading || !challenge.email}
            className="btn-secondary"
          >
            {es.twoFactor.resend}
          </button>
        </div>
      </form>
    </div>
  )
}
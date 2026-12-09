import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { AuthContext, type AuthContextValue } from './AuthContext'
import { createTokenStore } from './tokenStore'
import { es } from '../i18n/es'
import type { PlayerInfo } from '../api/types'

export interface AuthProviderProps {
  children: React.ReactNode
  http: {
    refresh: () => Promise<string | null>
    tokens: {
      setAccessToken: (token: string | null) => void
    }
  }
  authApi: {
    logout: (request: { refreshToken: string }) => Promise<void>
  }
}

export function AuthProvider({ children, http, authApi }: AuthProviderProps) {
  const [player, setPlayer] = useState<PlayerInfo | null>(null)
  const [initializing, setInitializing] = useState(true)
  const navigate = useNavigate()
  const tokenStore = useMemo(() => createTokenStore(), [])

  const signIn = useCallback(
    (tokens: { accessToken: string; refreshToken: string; player: PlayerInfo }) => {
      http.tokens.setAccessToken(tokens.accessToken)
      tokenStore.setRefreshToken(tokens.refreshToken)
      setPlayer(tokens.player)
    },
    [http, tokenStore]
  )

  const signOut = useCallback(async () => {
    const refreshToken = tokenStore.getRefreshToken()
    if (refreshToken) {
      try {
        await authApi.logout({ refreshToken })
      } catch {
      }
    }
    http.tokens.setAccessToken(null)
    tokenStore.clear()
    setPlayer(null)
    navigate('/login', { replace: true })
  }, [authApi, http, navigate, tokenStore])

  const restoreSession = useCallback(async (): Promise<boolean> => {
    const refreshToken = tokenStore.getRefreshToken()
    if (!refreshToken) {
      setInitializing(false)
      return false
    }
    const accessToken = await http.refresh()
    if (!accessToken) {
      tokenStore.clear()
      setPlayer(null)
      setInitializing(false)
      return false
    }
    setInitializing(false)
    return true
  }, [http, tokenStore])

  useEffect(() => {
    void restoreSession()
  }, [restoreSession])

  const value = useMemo<AuthContextValue>(
    () => ({
      player: initializing ? null : player,
      isAuthenticated: !initializing && player !== null,
      isModerator: player?.roles.includes('MODERATOR') ?? false,
      signIn,
      signOut,
      restoreSession
    }),
    [initializing, player, signIn, signOut, restoreSession]
  )

  if (initializing) {
    return <div data-testid="auth-loading">{es.auth.loading}</div>
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
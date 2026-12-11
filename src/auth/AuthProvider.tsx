import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { AuthContext, type AuthContextValue } from './AuthContext'
import { createTokenStore } from './tokenStore'
import { es } from '../i18n/es'
import type { AccountMe, AuthResponse, PlayerInfo } from '../api/types'

export interface AuthProviderProps {
  children: React.ReactNode
  http: {
    refresh: () => Promise<string | null>
    tokens: {
      setAccessToken: (token: string | null) => void
      getAccessToken: () => string | null
    }
  }
  authApi: {
    logout: (request: { refreshToken: string }) => Promise<void>
    refresh: (request: { refreshToken: string }) => Promise<AuthResponse>
  }
  accountsApi: {
    me: () => Promise<AccountMe>
  }
}

export function AuthProvider({ children, http, authApi, accountsApi }: AuthProviderProps) {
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

  const refreshTokens = useCallback(async (): Promise<boolean> => {
    const refreshToken = tokenStore.getRefreshToken()
    if (!refreshToken) return false
    try {
      const response = await authApi.refresh({ refreshToken })
      http.tokens.setAccessToken(response.accessToken)
      tokenStore.setRefreshToken(response.refreshToken)
      setPlayer(response.player)
      return true
    } catch {
      http.tokens.setAccessToken(null)
      tokenStore.clear()
      setPlayer(null)
      navigate('/login', { replace: true })
      return false
    }
  }, [authApi, http, navigate, tokenStore])

  const restoreSession = useCallback(async (): Promise<boolean> => {
    const refreshToken = tokenStore.getRefreshToken()
    if (!refreshToken) {
      setInitializing(false)
      return false
    }
    const refreshed = await refreshTokens()
    if (!refreshed) {
      setInitializing(false)
      return false
    }
    try {
      const me = await accountsApi.me()
      setPlayer({ playerId: me.playerId, displayName: me.displayName, roles: me.roles })
    } catch {
    }
    setInitializing(false)
    return true
  }, [accountsApi, refreshTokens, tokenStore])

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
      restoreSession,
      refreshTokens
    }),
    [initializing, player, signIn, signOut, restoreSession, refreshTokens]
  )

  if (initializing) {
    return <div data-testid="auth-loading">{es.auth.loading}</div>
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

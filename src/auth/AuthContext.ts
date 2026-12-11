import { createContext } from 'react'
import type { PlayerInfo } from '../api/types'

export interface AuthContextValue {
  player: PlayerInfo | null
  isAuthenticated: boolean
  isModerator: boolean
  signIn: (tokens: {
    accessToken: string
    refreshToken: string
    player: PlayerInfo
  }) => void
  signOut: () => Promise<void>
  restoreSession: () => Promise<boolean>
  refreshTokens: () => Promise<boolean>
}

export const AuthContext = createContext<AuthContextValue | null>(null)
AuthContext.displayName = 'AuthContext'
import { Navigate } from 'react-router-dom'
import { useAuth } from './useAuth'
import type { PlayerRole } from '../api/types'

export function RequireRole({
  role,
  children
}: {
  role: PlayerRole
  children: React.ReactNode
}) {
  const { isModerator } = useAuth()

  if (role === 'MODERATOR' && !isModerator) {
    return <Navigate to="/lobby" replace />
  }

  return <>{children}</>
}
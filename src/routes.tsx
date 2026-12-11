import { Routes, Route, Navigate } from 'react-router-dom'
import { RequireAuth } from './auth/RequireAuth'
import { RequireRole } from './auth/RequireRole'
import { AppLayout } from './components/AppLayout'
import { Login } from './pages/Login'
import { TwoFactor } from './pages/TwoFactor'
import { Lobby } from './pages/Lobby'
import { Profile } from './pages/Profile'
import { Matches } from './pages/Matches'
import { MatchDetail } from './pages/MatchDetail'
import { Shop } from './pages/Shop'
import { Inventory } from './pages/Inventory'
import { ModerationQueue } from './pages/ModerationQueue'
import { ModerationDetail } from './pages/ModerationDetail'
import { NotFound } from './pages/NotFound'
import type { AuthApi } from './api/auth'
import type { AccountsApi } from './api/accounts'
import type { MatchmakingApi } from './api/matchmaking'
import type { ProgressApi } from './api/progress'
import type { ShopApi } from './api/shop'
import type { ModerationApi } from './api/moderation'

export interface RoutesProps {
  authApi: AuthApi
  accountsApi: AccountsApi
  matchmakingApi: MatchmakingApi
  progressApi: ProgressApi
  shopApi: ShopApi
  moderationApi: ModerationApi
}

export function AppRoutes({
  authApi,
  accountsApi,
  matchmakingApi,
  progressApi,
  shopApi,
  moderationApi
}: RoutesProps) {
  return (
    <AppLayout>
      <Routes>
        {/* Rutas públicas */}
        <Route path="/login" element={<Login authApi={authApi} />} />
        <Route path="/2fa" element={<TwoFactor authApi={authApi} />} />

        {/* Rutas protegidas */}
        <Route
          path="/lobby"
          element={
            <RequireAuth>
              <Lobby matchmakingApi={matchmakingApi} />
            </RequireAuth>
          }
        />
        <Route
          path="/profile"
          element={
            <RequireAuth>
              <Profile progressApi={progressApi} />
            </RequireAuth>
          }
        />
        <Route
          path="/matches"
          element={
            <RequireAuth>
              <Matches progressApi={progressApi} />
            </RequireAuth>
          }
        />
        <Route
          path="/matches/:partidaId"
          element={
            <RequireAuth>
              <MatchDetail
                progressApi={progressApi}
                accountsApi={accountsApi}
                moderationApi={moderationApi}
              />
            </RequireAuth>
          }
        />
        <Route
          path="/shop"
          element={
            <RequireAuth>
              <Shop shopApi={shopApi} />
            </RequireAuth>
          }
        />
        <Route
          path="/inventory"
          element={
            <RequireAuth>
              <Inventory shopApi={shopApi} />
            </RequireAuth>
          }
        />

        {/* Rutas de moderación (solo MODERATOR) */}
        <Route
          path="/moderation"
          element={
            <RequireAuth>
              <RequireRole role="MODERATOR">
                <ModerationQueue moderationApi={moderationApi} />
              </RequireRole>
            </RequireAuth>
          }
        />
        <Route
          path="/moderation/reports/:reportId"
          element={
            <RequireAuth>
              <RequireRole role="MODERATOR">
                <ModerationDetail moderationApi={moderationApi} />
              </RequireRole>
            </RequireAuth>
          }
        />

        {/* Redirecciones y 404 */}
        <Route path="/" element={<Navigate to="/lobby" replace />} />
        <Route path="/403" element={<NotFound />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </AppLayout>
  )
}
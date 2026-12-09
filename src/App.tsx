import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { BrowserRouter } from 'react-router-dom'
import { ErrorBoundary } from './components/ErrorBoundary'
import { AppRoutes } from './routes'
import { createHttp } from './api/http'
import { createAuthApi } from './api/auth'
import { createAccountsApi } from './api/accounts'
import { createMatchmakingApi } from './api/matchmaking'
import { createProgressApi } from './api/progress'
import { createShopApi } from './api/shop'
import { createModerationApi } from './api/moderation'
import { createTokenStore } from './auth/tokenStore'
import { AuthProvider } from './auth/AuthProvider'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8080'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 30_000
    }
  }
})

const tokenStore = createTokenStore()
const http = createHttp({
  baseUrl: API_URL,
  getAccessToken: tokenStore.getAccessToken,
  getRefreshToken: tokenStore.getRefreshToken,
  onSessionExpired: () => {
    tokenStore.clear()
  }
})

const authApi = createAuthApi(http)
const accountsApi = createAccountsApi(http)
const matchmakingApi = createMatchmakingApi(http)
const progressApi = createProgressApi(http)
const shopApi = createShopApi(http)
const moderationApi = createModerationApi(http)

export function App() {
  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <BrowserRouter>
          <AuthProvider http={http} authApi={authApi}>
            <AppRoutes
              authApi={authApi}
              accountsApi={accountsApi}
              matchmakingApi={matchmakingApi}
              progressApi={progressApi}
              shopApi={shopApi}
              moderationApi={moderationApi}
            />
          </AuthProvider>
        </BrowserRouter>
      </QueryClientProvider>
    </ErrorBoundary>
  )
}
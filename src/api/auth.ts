import type { HttpClient } from './http'
import type {
  AuthResponse,
  GoogleAuthRequest,
  GoogleAuthResponse,
  LogoutRequest,
  RefreshRequest,
  TwoFactorVerifyRequest
} from './types'

const API = '/api/v1'

export function createAuthApi(http: HttpClient) {
  return {
    async google(request: GoogleAuthRequest): Promise<GoogleAuthResponse> {
      return http.request<GoogleAuthResponse>(`${API}/auth/google`, {
        method: 'POST',
        body: request,
        auth: false
      })
    },

    async verify2fa(request: TwoFactorVerifyRequest): Promise<AuthResponse> {
      return http.request<AuthResponse>(`${API}/auth/2fa/verify`, {
        method: 'POST',
        body: request,
        auth: false
      })
    },

    async refresh(request: RefreshRequest): Promise<AuthResponse> {
      return http.request<AuthResponse>(`${API}/auth/refresh`, {
        method: 'POST',
        body: request,
        auth: false
      })
    },

    async logout(request: LogoutRequest): Promise<void> {
      return http.request<void>(`${API}/auth/logout`, {
        method: 'POST',
        body: request
      })
    }
  }
}

export type AuthApi = ReturnType<typeof createAuthApi>
import type { HttpClient } from './http'
import type { AccountMe, PublicPlayer, UpdateDisplayNameRequest } from './types'

const API = '/api/v1'

export function createAccountsApi(http: HttpClient) {
  return {
    async me(): Promise<AccountMe> {
      return http.request<AccountMe>(`${API}/accounts/me`)
    },

    async updateDisplayName(request: UpdateDisplayNameRequest): Promise<AccountMe> {
      return http.request<AccountMe>(`${API}/accounts/me`, {
        method: 'PATCH',
        body: request
      })
    },

    async getPublicPlayers(ids: string[]): Promise<PublicPlayer[]> {
      const params = new URLSearchParams({ ids: ids.join(',') })
      return http.request<PublicPlayer[]>(`${API}/accounts/public?${params.toString()}`)
    }
  }
}

export type AccountsApi = ReturnType<typeof createAccountsApi>
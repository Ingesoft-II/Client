import type { HttpClient } from './http'
import type {
  ActiveMatchResponse,
  CreateTicketRequest,
  TicketResponse
} from './types'

const API = '/api/v1'

export function createMatchmakingApi(http: HttpClient) {
  return {
    async createTicket(request: CreateTicketRequest): Promise<TicketResponse> {
      return http.request<TicketResponse>(`${API}/matchmaking/tickets`, {
        method: 'POST',
        body: request
      })
    },

    async getTicket(ticketId: string): Promise<TicketResponse> {
      return http.request<TicketResponse>(
        `${API}/matchmaking/tickets/${encodeURIComponent(ticketId)}`
      )
    },

    async cancelTicket(ticketId: string): Promise<void> {
      return http.request<void>(
        `${API}/matchmaking/tickets/${encodeURIComponent(ticketId)}`,
        { method: 'DELETE' }
      )
    },

    async getActiveMatch(): Promise<ActiveMatchResponse | null> {
      try {
        return await http.request<ActiveMatchResponse>(
          `${API}/matchmaking/players/me/active-match`
        )
      } catch (error) {
        if (error && typeof error === 'object' && 'status' in error && (error as { status: number }).status === 404) {
          return null
        }
        throw error
      }
    }
  }
}

export type MatchmakingApi = ReturnType<typeof createMatchmakingApi>
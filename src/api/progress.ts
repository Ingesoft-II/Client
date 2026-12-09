import type { HttpClient } from './http'
import type {
  GameMode,
  MatchDetail,
  MatchSummary,
  PaginatedResponse,
  PlayerProgress,
  PublicPlayerProgress
} from './types'

const API = '/api/v1'

export function createProgressApi(http: HttpClient) {
  return {
    async me(): Promise<PlayerProgress> {
      return http.request<PlayerProgress>(`${API}/progress/me`)
    },

    async getPlayer(playerId: string): Promise<PublicPlayerProgress> {
      return http.request<PublicPlayerProgress>(
        `${API}/progress/players/${encodeURIComponent(playerId)}`
      )
    },

    async getMatches(
      page = 0,
      size = 20,
      mode?: GameMode
    ): Promise<PaginatedResponse<MatchSummary>> {
      const params = new URLSearchParams({ page: String(page), size: String(size) })
      if (mode) params.set('mode', mode)
      return http.request<PaginatedResponse<MatchSummary>>(
        `${API}/progress/me/matches?${params.toString()}`
      )
    },

    async getMatch(partidaId: string): Promise<MatchDetail> {
      return http.request<MatchDetail>(
        `${API}/progress/matches/${encodeURIComponent(partidaId)}`
      )
    }
  }
}

export type ProgressApi = ReturnType<typeof createProgressApi>
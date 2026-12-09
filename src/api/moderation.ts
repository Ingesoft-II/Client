import type { HttpClient } from './http'
import type {
  ApplySanctionRequest,
  ApplySanctionResponse,
  CreateReportRequest,
  CreateReportResponse,
  DismissReportRequest,
  PaginatedResponse,
  ReportDetail,
  ReportStatus
} from './types'

const API = '/api/v1'

export function createModerationApi(http: HttpClient) {
  return {
    async createReport(request: CreateReportRequest): Promise<CreateReportResponse> {
      return http.request<CreateReportResponse>(`${API}/moderation/reports`, {
        method: 'POST',
        body: request
      })
    },

    async getMyReports(page = 0, size = 20): Promise<PaginatedResponse<ReportDetail>> {
      const params = new URLSearchParams({ page: String(page), size: String(size) })
      return http.request<PaginatedResponse<ReportDetail>>(
        `${API}/moderation/reports/mine?${params.toString()}`
      )
    },

    async getReports(
      page = 0,
      size = 20,
      status?: ReportStatus,
      reportedPlayerId?: string
    ): Promise<PaginatedResponse<ReportDetail>> {
      const params = new URLSearchParams({ page: String(page), size: String(size) })
      if (status) params.set('status', status)
      if (reportedPlayerId) params.set('reportedPlayerId', reportedPlayerId)
      return http.request<PaginatedResponse<ReportDetail>>(
        `${API}/moderation/reports?${params.toString()}`
      )
    },

    async getReport(reportId: string): Promise<ReportDetail> {
      return http.request<ReportDetail>(
        `${API}/moderation/reports/${encodeURIComponent(reportId)}`
      )
    },

    async applySanction(
      reportId: string,
      request: ApplySanctionRequest
    ): Promise<ApplySanctionResponse> {
      return http.request<ApplySanctionResponse>(
        `${API}/moderation/reports/${encodeURIComponent(reportId)}/sanction`,
        { method: 'POST', body: request }
      )
    },

    async dismissReport(reportId: string, request: DismissReportRequest): Promise<void> {
      return http.request<void>(
        `${API}/moderation/reports/${encodeURIComponent(reportId)}/dismiss`,
        { method: 'POST', body: request }
      )
    }
  }
}

export type ModerationApi = ReturnType<typeof createModerationApi>
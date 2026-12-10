import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { es } from '../i18n/es'
import { Pagination } from '../components/Pagination'
import { ApiError } from '../api/http'
import type { ModerationApi } from '../api/moderation'
import type { ReportCategory, ReportStatus } from '../api/types'

const PAGE_SIZE = 20
const STATUSES: ReportStatus[] = ['OPEN', 'RESOLVED', 'DISMISSED']

export interface ModerationQueueProps {
  moderationApi: ModerationApi
}

const CATEGORY_LABELS: Record<ReportCategory, string> = {
  CHEAT: es.moderation.categoryCHEAT,
  ABUSIVE_CHAT: es.moderation.categoryABUSIVE_CHAT,
  GRIEFING: es.moderation.categoryGRIEFING,
  OTHER: es.moderation.categoryOTHER
}

const STATUS_LABELS: Record<ReportStatus, string> = {
  OPEN: es.moderation.statusOpen,
  RESOLVED: es.moderation.statusResolved,
  DISMISSED: es.moderation.statusDismissed
}

export function ModerationQueue({ moderationApi }: ModerationQueueProps) {
  const [page, setPage] = useState(0)
  const [status, setStatus] = useState<ReportStatus | undefined>(undefined)

  const { data, isLoading, error } = useQuery({
    queryKey: ['moderation', 'reports', page, status],
    queryFn: () => moderationApi.getReports(page, PAGE_SIZE, status)
  })

  if (isLoading) {
    return (
      <div className="page" role="status" aria-live="polite">
        {es.common.loading}
      </div>
    )
  }

  if (error) {
    const forbidden = error instanceof ApiError && error.status === 403
    const message = forbidden
      ? es.moderation.noAccess
      : error instanceof ApiError && error.detail
        ? error.detail
        : es.errors.unknown
    return (
      <div className="page">
        <div className="error-message" role="alert">
          {message}
        </div>
      </div>
    )
  }

  return (
    <div className="page moderation-queue-page">
      <h1>{es.moderation.queue}</h1>

      <div className="moderation-filter">
        <label htmlFor="moderation-status-filter">
          {es.moderation.filterStatus}
          <select
            id="moderation-status-filter"
            value={status ?? ''}
            onChange={(e) => {
              setStatus(e.target.value ? (e.target.value as ReportStatus) : undefined)
              setPage(0)
            }}
          >
            <option value="">{es.moderation.allStatuses}</option>
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {STATUS_LABELS[s]}
              </option>
            ))}
          </select>
        </label>
      </div>

      {data && data.items.length === 0 ? (
        <p role="status">{es.common.empty}</p>
      ) : (
        <>
          <table className="moderation-table">
            <thead>
              <tr>
                <th>{es.moderation.report}</th>
                <th>{es.moderation.reportedPlayer}</th>
                <th>{es.moderation.category}</th>
                <th>{es.moderation.status}</th>
                <th>{es.moderation.createdAt}</th>
                <th>{es.moderation.title}</th>
              </tr>
            </thead>
            <tbody>
              {data?.items.map((report) => (
                <tr key={report.reportId}>
                  <td>{report.reportId}</td>
                  <td>{report.reportedPlayerId}</td>
                  <td>{CATEGORY_LABELS[report.category]}</td>
                  <td>
                    <span className={`badge badge-${report.status.toLowerCase()}`}>
                      {STATUS_LABELS[report.status]}
                    </span>
                  </td>
                  <td>{new Date(report.createdAt).toLocaleDateString()}</td>
                  <td>
                    <Link
                      to={`/moderation/reports/${report.reportId}`}
                      className="btn-small"
                      aria-label={`${es.moderation.viewReport} ${report.reportId}`}
                    >
                      {es.moderation.view}
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {data && (
            <Pagination
              page={data.page}
              size={data.size}
              total={data.total}
              onChange={setPage}
            />
          )}
        </>
      )}
    </div>
  )
}
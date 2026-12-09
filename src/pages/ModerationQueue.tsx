import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { es } from '../i18n/es'
import { Pagination } from '../components/Pagination'
import type { ModerationApi } from '../api/moderation'
import type { ReportStatus } from '../api/types'

const PAGE_SIZE = 20
const STATUSES: ReportStatus[] = ['OPEN', 'RESOLVED', 'DISMISSED']

export interface ModerationQueueProps {
  moderationApi: ModerationApi
}

export function ModerationQueue({ moderationApi }: ModerationQueueProps) {
  const [page, setPage] = useState(0)
  const [status, setStatus] = useState<ReportStatus | undefined>(undefined)

  const { data, isLoading, error } = useQuery({
    queryKey: ['moderation', 'reports', page, status],
    queryFn: () => moderationApi.getReports(page, PAGE_SIZE, status)
  })

  if (isLoading) return <div className="page">{es.common.loading}</div>
  if (error) {
    const statusCode = (error as { status?: number })?.status
    if (statusCode === 403) {
      return (
        <div className="page">
          <div className="error-message" role="alert">
            {es.moderation.noAccess}
          </div>
        </div>
      )
    }
    return (
      <div className="page">
        <div className="error-message" role="alert">
          {es.errors.unknown}
        </div>
      </div>
    )
  }

  return (
    <div className="page moderation-queue-page">
      <h1>{es.moderation.queue}</h1>

      <div className="moderation-filter">
        <label>
          {es.moderation.filterStatus}
          <select
            value={status ?? ''}
            onChange={(e) => {
              setStatus(e.target.value ? (e.target.value as ReportStatus) : undefined)
              setPage(0)
            }}
          >
            <option value="">{es.moderation.allStatuses}</option>
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {s === 'OPEN'
                  ? es.moderation.statusOpen
                  : s === 'RESOLVED'
                    ? es.moderation.statusResolved
                    : es.moderation.statusDismissed}
              </option>
            ))}
          </select>
        </label>
      </div>

      {data && data.items.length === 0 ? (
        <p>{es.common.empty}</p>
      ) : (
        <>
          <table className="moderation-table">
            <thead>
              <tr>
                <th>{es.moderation.report}</th>
                <th>{es.moderation.reportedPlayer}</th>
                <th>{es.moderation.category}</th>
                <th>{es.moderation.status}</th>
                <th>Fecha</th>
                <th>Acción</th>
              </tr>
            </thead>
            <tbody>
              {data?.items.map((report) => (
                <tr key={report.reportId}>
                  <td>{report.reportId}</td>
                  <td>{report.reportedPlayerId}</td>
                  <td>{report.category}</td>
                  <td>
                    <span className={`badge badge-${report.status.toLowerCase()}`}>
                      {report.status === 'OPEN'
                        ? es.moderation.statusOpen
                        : report.status === 'RESOLVED'
                          ? es.moderation.statusResolved
                          : es.moderation.statusDismissed}
                    </span>
                  </td>
                  <td>{new Date(report.createdAt).toLocaleDateString()}</td>
                  <td>
                    <Link to={`/moderation/reports/${report.reportId}`} className="btn-small">
                      Ver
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
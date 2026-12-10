import { useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { es } from '../i18n/es'
import { ApiError } from '../api/http'
import type { ModerationApi } from '../api/moderation'
import type { ReportCategory, ReportDetail, SanctionType } from '../api/types'

const SANCTION_TYPES: SanctionType[] = ['WARNING', 'SUSPENSION', 'BAN']

const CATEGORY_LABELS: Record<ReportCategory, string> = {
  CHEAT: es.moderation.categoryCHEAT,
  ABUSIVE_CHAT: es.moderation.categoryABUSIVE_CHAT,
  GRIEFING: es.moderation.categoryGRIEFING,
  OTHER: es.moderation.categoryOTHER
}

const SANCTION_TYPE_LABELS: Record<SanctionType, string> = {
  WARNING: es.moderation.sanctionTypeWARNING,
  SUSPENSION: es.moderation.sanctionTypeSUSPENSION,
  BAN: es.moderation.sanctionTypeBAN
}

function formatConfidence(confidence: number): string {
  return `${Math.round(confidence * 100)}%`
}

export interface ModerationDetailProps {
  moderationApi: ModerationApi
}

function initialSanctionType(report: ReportDetail): SanctionType {
  return report.suggestedSanction?.type ?? 'WARNING'
}

function initialDurationHours(report: ReportDetail): number {
  return report.suggestedSanction?.durationHours ?? 24
}

export function ModerationDetail({ moderationApi }: ModerationDetailProps) {
  const { reportId } = useParams<{ reportId: string }>()
  const navigate = useNavigate()
  const queryClient = useQueryClient()

  const [sanctionType, setSanctionType] = useState<SanctionType>('WARNING')
  const [durationHours, setDurationHours] = useState<number>(24)
  const [reason, setReason] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [confirmAction, setConfirmAction] = useState<'sanction' | 'dismiss' | null>(null)
  const [formInitialized, setFormInitialized] = useState(false)

  const { data: report, isLoading, error: queryError } = useQuery({
    queryKey: ['moderation', 'report', reportId],
    queryFn: () => moderationApi.getReport(reportId!),
    enabled: !!reportId
  })

  if (report && !formInitialized) {
    if (report.suggestedSanction) {
      setSanctionType(initialSanctionType(report))
      setDurationHours(initialDurationHours(report))
    }
    setFormInitialized(true)
  }

  const handleSanction = async () => {
    if (!reportId) return

    setSubmitting(true)
    setError(null)
    try {
      await moderationApi.applySanction(reportId, {
        type: sanctionType,
        durationHours: sanctionType === 'SUSPENSION' ? durationHours : null,
        reason
      })
      await queryClient.invalidateQueries({ queryKey: ['moderation'] })
      navigate('/moderation')
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setError(es.moderation.alreadyResolved)
      } else {
        setError(es.errors.unknown)
      }
    } finally {
      setSubmitting(false)
      setConfirmAction(null)
    }
  }

  const handleDismiss = async () => {
    if (!reportId || !reason.trim()) return

    setSubmitting(true)
    setError(null)
    try {
      await moderationApi.dismissReport(reportId, { reason })
      await queryClient.invalidateQueries({ queryKey: ['moderation'] })
      navigate('/moderation')
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setError(es.moderation.alreadyResolved)
      } else {
        setError(es.errors.unknown)
      }
    } finally {
      setSubmitting(false)
      setConfirmAction(null)
    }
  }

  const requestSanction = () => {
    if (!reason.trim()) {
      setError(es.moderation.sanctionReasonRequired)
      return
    }
    setConfirmAction('sanction')
  }

  const requestDismiss = () => {
    if (!reason.trim()) {
      setError(es.moderation.sanctionReasonRequired)
      return
    }
    setConfirmAction('dismiss')
  }

  if (isLoading) {
    return (
      <div className="page" role="status" aria-live="polite">
        {es.common.loading}
      </div>
    )
  }

  if (queryError || !report) {
    const forbidden = queryError instanceof ApiError && queryError.status === 403
    const message = forbidden
      ? es.moderation.noAccess
      : queryError instanceof ApiError && queryError.detail
        ? queryError.detail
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
    <div className="page moderation-detail-page">
      <h1>
        {es.moderation.report} {report.reportId}
      </h1>

      <section className="report-info">
        <p>
          <strong>{es.moderation.reportedPlayer}:</strong> {report.reportedPlayerId}
        </p>
        <p>
          <strong>{es.moderation.reporterPlayer}:</strong> {report.reporterPlayerId}
        </p>
        <p>
          <strong>{es.moderation.partida}:</strong> {report.partidaId}
        </p>
        <p>
          <strong>{es.moderation.category}:</strong> {CATEGORY_LABELS[report.category]}
        </p>
        <p>
          <strong>{es.moderation.reason}:</strong> {report.reason}
        </p>
        <p>
          <strong>{es.moderation.status}:</strong>{' '}
          {report.status === 'OPEN'
            ? es.moderation.statusOpen
            : report.status === 'RESOLVED'
              ? es.moderation.statusResolved
              : es.moderation.statusDismissed}
        </p>
      </section>

      <section className="evidence">
        <h2>{es.moderation.evidence}</h2>

        {report.evidence.antiCheatAlerts.length > 0 ? (
          <div>
            <h3>{es.moderation.antiCheatAlerts}</h3>
            <ul>
              {report.evidence.antiCheatAlerts.map((alert) => (
                <li key={alert.alertId}>
                  {es.moderation.antiCheatType}: {alert.type} ·{' '}
                  {es.moderation.antiCheatConfidence}:{' '}
                  {formatConfidence(alert.confidence)} ·{' '}
                  {es.moderation.antiCheatDetectedAt}:{' '}
                  {new Date(alert.detectedAt).toLocaleDateString()}
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <p>{es.moderation.noAlerts}</p>
        )}

        <p>
          <strong>{es.moderation.otherReports}:</strong> {report.evidence.otherReportsCount}
        </p>

        <p>
          <strong>{es.moderation.replay}:</strong>{' '}
          {report.evidence.replayUrl ?? es.moderation.replayUnavailable}
        </p>

        {report.history.length > 0 ? (
          <div>
            <h3>{es.moderation.history}</h3>
            <ul>
              {report.history.map((sanction) => (
                <li key={sanction.sanctionId}>
                  {SANCTION_TYPE_LABELS[sanction.type]} — {sanction.reason} (
                  {new Date(sanction.appliedAt).toLocaleDateString()})
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <p>{es.moderation.noHistory}</p>
        )}

        {report.suggestedSanction && (
          <div className="suggested-sanction">
            <h3>{es.moderation.suggestedSanction}</h3>
            <p>
              {SANCTION_TYPE_LABELS[report.suggestedSanction.type]}
              {report.suggestedSanction.durationHours !== null &&
                ` (${report.suggestedSanction.durationHours}h)`}
            </p>
          </div>
        )}
      </section>

      <section className="sanction-form">
        <h2>{es.moderation.applySanction}</h2>

        <label htmlFor="sanction-type">
          {es.moderation.sanctionType}
          <select
            id="sanction-type"
            value={sanctionType}
            onChange={(e) => setSanctionType(e.target.value as SanctionType)}
            disabled={submitting}
          >
            {SANCTION_TYPES.map((type) => (
              <option key={type} value={type}>
                {SANCTION_TYPE_LABELS[type]}
              </option>
            ))}
          </select>
        </label>

        {sanctionType === 'SUSPENSION' && (
          <label htmlFor="sanction-duration">
            {es.moderation.sanctionDuration}
            <input
              id="sanction-duration"
              type="number"
              min={1}
              max={720}
              value={durationHours}
              onChange={(e) => setDurationHours(Number(e.target.value))}
              disabled={submitting}
            />
          </label>
        )}

        <label htmlFor="sanction-reason">
          {es.moderation.sanctionReason}
          <textarea
            id="sanction-reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            rows={3}
            disabled={submitting}
            required
          />
        </label>

        {error && (
          <div className="error-message" role="alert">
            {error}
          </div>
        )}

        <div className="form-actions">
          <button
            type="button"
            onClick={requestSanction}
            disabled={submitting}
            className="btn-danger"
          >
            {es.moderation.applySanction}
          </button>
          <button
            type="button"
            onClick={requestDismiss}
            disabled={submitting}
            className="btn-secondary"
          >
            {es.moderation.dismiss}
          </button>
        </div>
      </section>

      {confirmAction && (
        <div
          className="dialog-overlay"
          role="dialog"
          aria-modal="true"
          aria-labelledby="moderation-confirm-title"
        >
          <div className="dialog">
            <h2 id="moderation-confirm-title">
              {confirmAction === 'sanction'
                ? es.moderation.sanctionConfirmTitle
                : es.moderation.dismissConfirmTitle}
            </h2>
            <p>
              {confirmAction === 'sanction'
                ? es.moderation.sanctionConfirm
                : es.moderation.dismissConfirm}
            </p>
            <div className="dialog-actions">
              <button
                type="button"
                onClick={() => setConfirmAction(null)}
                disabled={submitting}
              >
                {es.common.cancel}
              </button>
              <button
                type="button"
                onClick={() => void (confirmAction === 'sanction' ? handleSanction() : handleDismiss())}
                disabled={submitting}
                className={confirmAction === 'sanction' ? 'btn-danger' : 'btn-secondary'}
              >
                {submitting
                  ? confirmAction === 'sanction'
                    ? es.moderation.applying
                    : es.moderation.dismissing
                  : es.common.confirm}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
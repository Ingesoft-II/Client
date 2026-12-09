import { useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { es } from '../i18n/es'
import type { ModerationApi } from '../api/moderation'
import type { SanctionType } from '../api/types'

export interface ModerationDetailProps {
  moderationApi: ModerationApi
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
  const [showConfirm, setShowConfirm] = useState(false)

  const { data: report, isLoading, error: queryError } = useQuery({
    queryKey: ['moderation', 'report', reportId],
    queryFn: () => moderationApi.getReport(reportId!),
    enabled: !!reportId
  })

  const [formInitialized, setFormInitialized] = useState(false)
  if (report && !formInitialized) {
    if (report.suggestedSanction) {
      setSanctionType(report.suggestedSanction.type)
      if (report.suggestedSanction.durationHours !== null) {
        setDurationHours(report.suggestedSanction.durationHours)
      }
    }
    setFormInitialized(true)
  }

  const handleSanction = async () => {
    if (!reportId || !reason.trim()) return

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
      const status = (err as { status?: number })?.status
      if (status === 409) {
        setError(es.moderation.alreadyResolved)
      } else {
        setError(es.errors.unknown)
      }
    } finally {
      setSubmitting(false)
      setShowConfirm(false)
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
      setError(es.errors.unknown)
    } finally {
      setSubmitting(false)
    }
  }

  if (isLoading) return <div className="page">{es.common.loading}</div>
  if (queryError || !report) {
    return (
      <div className="page">
        <div className="error-message" role="alert">
          {es.errors.unknown}
        </div>
      </div>
    )
  }

  return (
    <div className="page moderation-detail-page">
      <h1>{es.moderation.report} {report.reportId}</h1>

      <section className="report-info">
        <p>
          <strong>{es.moderation.reportedPlayer}:</strong> {report.reportedPlayerId}
        </p>
        <p>
          <strong>{es.moderation.category}:</strong> {report.category}
        </p>
        <p>
          <strong>{es.moderation.reason}:</strong> {report.reason}
        </p>
        <p>
          <strong>{es.moderation.status}:</strong> {report.status}
        </p>
      </section>

      <section className="evidence">
        <h2>{es.moderation.evidence}</h2>

        {report.evidence.antiCheatAlerts.length > 0 && (
          <div>
            <h3>{es.moderation.antiCheatAlerts}</h3>
            <ul>
              {report.evidence.antiCheatAlerts.map((alert) => (
                <li key={alert.alertId}>
                  {alert.type} (confianza: {(alert.confidence * 100).toFixed(0)}%)
                </li>
              ))}
            </ul>
          </div>
        )}

        {report.evidence.otherReportsCount > 0 && (
          <p>
            <strong>{es.moderation.otherReports}:</strong> {report.evidence.otherReportsCount}
          </p>
        )}

        {report.history.length > 0 && (
          <div>
            <h3>{es.moderation.history}</h3>
            <ul>
              {report.history.map((sanction) => (
                <li key={sanction.sanctionId}>
                  {sanction.type} — {sanction.reason} ({new Date(sanction.appliedAt).toLocaleDateString()})
                </li>
              ))}
            </ul>
          </div>
        )}

        {report.suggestedSanction && (
          <div className="suggested-sanction">
            <h3>{es.moderation.suggestedSanction}</h3>
            <p>
              {report.suggestedSanction.type}
              {report.suggestedSanction.durationHours !== null &&
                ` (${report.suggestedSanction.durationHours}h)`}
            </p>
          </div>
        )}
      </section>

      <section className="sanction-form">
        <h2>{es.moderation.applySanction}</h2>

        <label>
          {es.moderation.sanctionType}
          <select
            value={sanctionType}
            onChange={(e) => setSanctionType(e.target.value as SanctionType)}
            disabled={submitting}
          >
            <option value="WARNING">WARNING</option>
            <option value="SUSPENSION">SUSPENSION</option>
            <option value="BAN">BAN</option>
          </select>
        </label>

        {sanctionType === 'SUSPENSION' && (
          <label>
            {es.moderation.sanctionDuration}
            <input
              type="number"
              min={1}
              max={720}
              value={durationHours}
              onChange={(e) => setDurationHours(Number(e.target.value))}
              disabled={submitting}
            />
          </label>
        )}

        <label>
          {es.moderation.sanctionReason}
          <textarea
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
            onClick={() => setShowConfirm(true)}
            disabled={submitting || !reason.trim()}
            className="btn-danger"
          >
            {es.moderation.applySanction}
          </button>
          <button
            onClick={handleDismiss}
            disabled={submitting || !reason.trim()}
            className="btn-secondary"
          >
            {es.moderation.dismiss}
          </button>
        </div>
      </section>

      {showConfirm && (
        <div className="dialog-overlay" role="dialog" aria-modal="true">
          <div className="dialog">
            <p>{es.moderation.sanctionConfirm}</p>
            <div className="dialog-actions">
              <button onClick={() => setShowConfirm(false)} disabled={submitting}>
                {es.common.cancel}
              </button>
              <button onClick={handleSanction} disabled={submitting} className="btn-danger">
                {es.common.confirm}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
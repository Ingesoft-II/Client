import { useState } from 'react'
import { es } from '../i18n/es'
import { ApiError } from '../api/http'
import type { CreateReportRequest, ReportCategory } from '../api/types'

export interface ReportDialogProps {
  partidaId: string
  reportedPlayerId: string
  reportedPlayerName?: string
  onSubmit: (request: CreateReportRequest) => Promise<void>
  onClose: () => void
}

const CATEGORIES: ReportCategory[] = ['CHEAT', 'ABUSIVE_CHAT', 'GRIEFING', 'OTHER']

const CATEGORY_LABELS: Record<ReportCategory, string> = {
  CHEAT: es.report.categoryCHEAT,
  ABUSIVE_CHAT: es.report.categoryABUSIVE_CHAT,
  GRIEFING: es.report.categoryGRIEFING,
  OTHER: es.report.categoryOTHER
}

const MAX_REASON_LENGTH = 500

export function mapReportError(err: unknown): string {
  if (err instanceof ApiError) {
    switch (err.status) {
      case 422: {
        const hint = `${err.type} ${err.detail}`.toLowerCase()
        if (hint.includes('auto-reporte') || hint.includes('ti mismo') || hint.includes('yourself')) {
          return es.report.errorSelf
        }
        if (hint.includes('no-compartieron') || hint.includes('no compartieron') || hint.includes('partida')) {
          return es.report.errorNoMatch
        }
        return err.detail || es.report.errorNoMatch
      }
      case 409:
        return es.report.errorDuplicate
      case 429:
        return es.report.errorLimit
      default:
        return err.detail || es.errors.unknown
    }
  }
  return es.errors.unknown
}

export function ReportDialog({
  partidaId,
  reportedPlayerId,
  reportedPlayerName,
  onSubmit,
  onClose
}: ReportDialogProps) {
  const [category, setCategory] = useState<ReportCategory>('CHEAT')
  const [reason, setReason] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const trimmed = reason.trim()
  const reasonValid = trimmed.length > 0 && trimmed.length <= MAX_REASON_LENGTH

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!reasonValid) {
      setError(es.report.reasonRequired)
      return
    }

    setSubmitting(true)
    setError(null)
    try {
      await onSubmit({
        reportedPlayerId,
        partidaId,
        category,
        reason: trimmed
      })
      onClose()
    } catch (err) {
      setError(mapReportError(err))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div
      className="dialog-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="report-title"
    >
      <div className="dialog">
        <h2 id="report-title">{es.report.title}</h2>
        <p className="report-player">
          {es.report.reportedPlayer}:{' '}
          <strong>{reportedPlayerName ?? reportedPlayerId}</strong>
        </p>
        <form onSubmit={(e) => void handleSubmit(e)}>
          <label>
            {es.report.categoryLabel}
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as ReportCategory)}
              disabled={submitting}
            >
              {CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {CATEGORY_LABELS[cat]}
                </option>
              ))}
            </select>
          </label>

          <label>
            {es.report.reasonLabel}
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={es.report.reasonPlaceholder}
              maxLength={MAX_REASON_LENGTH}
              rows={4}
              disabled={submitting}
              required
            />
            <span className="char-counter" aria-live="polite">
              {es.report.reasonCounter.replace('{count}', String(trimmed.length))}
            </span>
          </label>

          {error && (
            <div className="error-message" role="alert">
              {error}
            </div>
          )}

          <div className="dialog-actions">
            <button type="button" onClick={onClose} disabled={submitting}>
              {es.common.cancel}
            </button>
            <button type="submit" disabled={submitting || !reasonValid}>
              {submitting ? es.report.submitting : es.report.submit}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
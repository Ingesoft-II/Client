import { useState } from 'react'
import { es } from '../i18n/es'
import type { CreateReportRequest, ReportCategory } from '../api/types'

export interface ReportDialogProps {
  partidaId: string
  reportedPlayerId: string
  onSubmit: (request: CreateReportRequest) => Promise<void>
  onClose: () => void
}

const CATEGORIES: ReportCategory[] = ['CHEAT', 'ABUSIVE_CHAT', 'GRIEFING', 'OTHER']

export function ReportDialog({
  partidaId,
  reportedPlayerId,
  onSubmit,
  onClose
}: ReportDialogProps) {
  const [category, setCategory] = useState<ReportCategory>('CHEAT')
  const [reason, setReason] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (reason.length === 0 || reason.length > 500) {
      setError('El motivo debe tener entre 1 y 500 caracteres.')
      return
    }

    setSubmitting(true)
    setError(null)
    try {
      await onSubmit({
        reportedPlayerId,
        partidaId,
        category,
        reason
      })
      onClose()
    } catch (err) {
      const status = (err as { status?: number })?.status
      let message: string = es.errors.unknown
      if (status === 422) {
        const detail = (err as { detail?: string })?.detail ?? ''
        if (detail.toLowerCase().includes('ti mismo') || detail.toLowerCase().includes('yourself')) {
          message = es.report.errorSelf
        } else {
          message = es.report.errorNoMatch
        }
      } else if (status === 409) {
        message = es.report.errorDuplicate
      } else if (status === 429) {
        message = es.report.errorLimit
      }
      setError(message)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="dialog-overlay" role="dialog" aria-modal="true" aria-labelledby="report-title">
      <div className="dialog">
        <h2 id="report-title">{es.report.title}</h2>
        <form onSubmit={handleSubmit}>
          <label>
            {es.report.categoryLabel}
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as ReportCategory)}
              disabled={submitting}
            >
              {CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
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
              maxLength={500}
              rows={4}
              disabled={submitting}
              required
            />
            <span className="char-counter">
              {es.report.reasonCounter.replace('{count}', String(reason.length))}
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
            <button type="submit" disabled={submitting || reason.length === 0}>
              {submitting ? '…' : es.report.submit}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
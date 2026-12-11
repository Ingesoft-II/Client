import { es } from '../i18n/es'

export interface PaginationProps {
  page: number
  size: number
  total: number
  onChange: (page: number) => void
}

export function Pagination({ page, size, total, onChange }: PaginationProps) {
  const totalPages = Math.ceil(total / size)
  if (totalPages <= 1) return null

  const canPrev = page > 0
  const canNext = page < totalPages - 1

  return (
    <nav className="pagination" aria-label="Paginación">
      <button
        onClick={() => onChange(page - 1)}
        disabled={!canPrev}
        aria-label={es.common.previous}
      >
        ← {es.common.previous}
      </button>
      <span aria-current="page">
        {es.common.page} {page + 1} {es.common.of} {totalPages}
      </span>
      <button
        onClick={() => onChange(page + 1)}
        disabled={!canNext}
        aria-label={es.common.next}
      >
        {es.common.next} →
      </button>
    </nav>
  )
}
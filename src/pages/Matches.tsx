import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { es } from '../i18n/es'
import { Pagination } from '../components/Pagination'
import { ApiError } from '../api/http'
import type { ProgressApi } from '../api/progress'
import type { GameMode, MatchSummary } from '../api/types'

const PAGE_SIZE = 20

export interface MatchesProps {
  progressApi: ProgressApi
}

function formatRatingDelta(delta: number | null | undefined): string {
  if (delta === null || delta === undefined) return '—'
  return `${delta > 0 ? '+' : ''}${delta}`
}

export function Matches({ progressApi }: MatchesProps) {
  const [page, setPage] = useState(0)
  const [mode, setMode] = useState<GameMode | undefined>(undefined)

  const { data, isLoading, error } = useQuery({
    queryKey: ['progress', 'matches', page, mode],
    queryFn: () => progressApi.getMatches(page, PAGE_SIZE, mode)
  })

  if (isLoading) {
    return (
      <div className="page" role="status" aria-live="polite">
        {es.common.loading}
      </div>
    )
  }

  if (error) {
    const message = error instanceof ApiError && error.detail ? error.detail : es.errors.unknown
    return (
      <div className="page">
        <div className="error-message" role="alert">
          {message}
        </div>
      </div>
    )
  }

  const renderRow = (match: MatchSummary) => (
    <tr key={match.partidaId}>
      <td>
        <Link to={`/matches/${match.partidaId}`}>{match.partidaId}</Link>
      </td>
      <td>{new Date(match.playedAt).toLocaleDateString()}</td>
      <td>{match.map}</td>
      <td>{match.mode === 'RANKED' ? es.lobby.modeRanked : es.lobby.modeArcade}</td>
      <td className={match.result === 'WIN' ? 'win' : 'loss'}>
        {match.result === 'WIN' ? es.matches.resultWin : es.matches.resultLoss}
      </td>
      <td>{match.kills}</td>
      <td>{match.deaths}</td>
      <td>{match.assists}</td>
      <td>{match.score}</td>
      <td>{formatRatingDelta(match.ratingDelta)}</td>
    </tr>
  )

  return (
    <div className="page matches-page">
      <h1>{es.matches.title}</h1>

      <div className="matches-filter">
        <label>
          {es.matches.filterMode}
          <select
            value={mode ?? ''}
            onChange={(e) => {
              setMode(e.target.value ? (e.target.value as GameMode) : undefined)
              setPage(0)
            }}
          >
            <option value="">{es.matches.allModes}</option>
            <option value="RANKED">{es.lobby.modeRanked}</option>
            <option value="ARCADE">{es.lobby.modeArcade}</option>
          </select>
        </label>
      </div>

      {data && data.items.length === 0 ? (
        <p role="status">{es.common.empty}</p>
      ) : (
        <>
          <table className="matches-table">
            <thead>
              <tr>
                <th>{es.matches.match}</th>
                <th>{es.matches.date}</th>
                <th>{es.matches.map}</th>
                <th>{es.matches.mode}</th>
                <th>{es.matches.result}</th>
                <th>{es.matches.kills}</th>
                <th>{es.matches.deaths}</th>
                <th>{es.matches.assists}</th>
                <th>{es.matches.score}</th>
                <th>{es.matches.ratingChange}</th>
              </tr>
            </thead>
            <tbody>{data?.items.map(renderRow)}</tbody>
          </table>

          {data && (
            <Pagination page={data.page} size={data.size} total={data.total} onChange={setPage} />
          )}
        </>
      )}
    </div>
  )
}
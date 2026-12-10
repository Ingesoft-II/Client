import { useState } from 'react'
import { useParams, Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { es } from '../i18n/es'
import { ReportDialog } from '../components/ReportDialog'
import { Toasts, useToasts } from '../components/Toasts'
import { ApiError } from '../api/http'
import type { ProgressApi } from '../api/progress'
import type { AccountsApi } from '../api/accounts'
import type { ModerationApi } from '../api/moderation'
import type { MatchPlayer, PublicPlayer } from '../api/types'

const MAX_PUBLIC_IDS = 20

export interface MatchDetailProps {
  progressApi: ProgressApi
  accountsApi: AccountsApi
  moderationApi: ModerationApi
}

function formatRatingDelta(delta: number | null | undefined): string {
  if (delta === null || delta === undefined) return '—'
  return `${delta > 0 ? '+' : ''}${delta}`
}

export function MatchDetail({ progressApi, accountsApi, moderationApi }: MatchDetailProps) {
  const { partidaId } = useParams<{ partidaId: string }>()
  const [reportDialog, setReportDialog] = useState<{ playerId: string } | null>(null)
  const { toasts, addToast, removeToast } = useToasts()

  const { data: match, isLoading, error } = useQuery({
    queryKey: ['progress', 'match', partidaId],
    queryFn: () => progressApi.getMatch(partidaId!),
    enabled: !!partidaId
  })

  const allPlayerIds = match
    ? Array.from(
        new Set([...match.teamA.map((p) => p.playerId), ...match.teamB.map((p) => p.playerId)])
      )
    : []

  const publicIds = allPlayerIds.slice(0, MAX_PUBLIC_IDS)

  const { data: publicPlayers } = useQuery({
    queryKey: ['accounts', 'public', publicIds.join(',')],
    queryFn: () => accountsApi.getPublicPlayers(publicIds),
    enabled: publicIds.length > 0
  })

  const getPlayerName = (playerId: string): string => {
    const player = publicPlayers?.find((p: PublicPlayer) => p.playerId === playerId)
    return player?.displayName ?? playerId
  }

  const handleReport = async (request: Parameters<ModerationApi['createReport']>[0]) => {
    await moderationApi.createReport(request)
    addToast('success', es.report.success)
  }

  if (isLoading) {
    return (
      <div className="page" role="status" aria-live="polite">
        {es.common.loading}
      </div>
    )
  }

  if (error) {
    const status = error instanceof ApiError ? error.status : undefined
    if (status === 403) {
      return (
        <div className="page">
          <div className="error-message" role="alert">
            {es.matches.notParticipant}
          </div>
          <Link to="/matches">{es.common.back}</Link>
        </div>
      )
    }
    const message = error instanceof ApiError && error.detail ? error.detail : es.errors.unknown
    return (
      <div className="page">
        <div className="error-message" role="alert">
          {message}
        </div>
      </div>
    )
  }

  if (!match) {
    return (
      <div className="page">
        <p role="status">{es.common.empty}</p>
      </div>
    )
  }

  const renderTeam = (team: MatchPlayer[], teamName: 'A' | 'B') => (
    <div className="team">
      <h3>
        {es.lobby.team} {teamName} {match.winner === teamName && '🏆'}
      </h3>
      <table>
        <thead>
          <tr>
            <th>{es.matches.player}</th>
            <th>{es.profile.kills}</th>
            <th>{es.profile.deaths}</th>
            <th>{es.profile.assists}</th>
            <th>{es.matches.score}</th>
            <th>{es.matches.ratingChange}</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {team.map((player) => (
            <tr key={player.playerId}>
              <td>{getPlayerName(player.playerId)}</td>
              <td>{player.kills}</td>
              <td>{player.deaths}</td>
              <td>{player.assists}</td>
              <td>{player.score}</td>
              <td>{formatRatingDelta(player.ratingDelta)}</td>
              <td>
                <button
                  onClick={() => setReportDialog({ playerId: player.playerId })}
                  className="btn-small"
                >
                  {es.matches.reportPlayer}
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )

  return (
    <div className="page match-detail-page">
      <h1>{es.matches.detail}</h1>

      <div className="match-info">
        <p>
          <strong>{es.matches.map}:</strong> {match.map}
        </p>
        <p>
          <strong>{es.matches.mode}:</strong>{' '}
          {match.mode === 'RANKED' ? es.lobby.modeRanked : es.lobby.modeArcade}
        </p>
        <p>
          <strong>{es.matches.region}:</strong> {match.region}
        </p>
        <p>
          <strong>{es.matches.winner}:</strong> {es.lobby.team} {match.winner}
        </p>
        <p>
          <strong>{es.matches.startedAt}:</strong>{' '}
          {new Date(match.startedAt).toLocaleString()}
        </p>
        <p>
          <strong>{es.matches.endedAt}:</strong> {new Date(match.endedAt).toLocaleString()}
        </p>
      </div>

      <div className="teams">
        {renderTeam(match.teamA, 'A')}
        {renderTeam(match.teamB, 'B')}
      </div>

      <Link to="/matches" className="btn-secondary">
        {es.common.back}
      </Link>

      {reportDialog && partidaId && (
        <ReportDialog
          partidaId={partidaId}
          reportedPlayerId={reportDialog.playerId}
          reportedPlayerName={getPlayerName(reportDialog.playerId)}
          onSubmit={handleReport}
          onClose={() => setReportDialog(null)}
        />
      )}

      <Toasts toasts={toasts} onRemove={removeToast} />
    </div>
  )
}
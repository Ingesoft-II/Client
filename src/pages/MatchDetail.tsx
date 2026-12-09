import { useState } from 'react'
import { useParams, Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { es } from '../i18n/es'
import { ReportDialog } from '../components/ReportDialog'
import type { ProgressApi } from '../api/progress'
import type { AccountsApi } from '../api/accounts'
import type { ModerationApi } from '../api/moderation'
import type { MatchPlayer, PublicPlayer } from '../api/types'

export interface MatchDetailProps {
  progressApi: ProgressApi
  accountsApi: AccountsApi
  moderationApi: ModerationApi
}

export function MatchDetail({ progressApi, accountsApi, moderationApi }: MatchDetailProps) {
  const { partidaId } = useParams<{ partidaId: string }>()
  const [reportDialog, setReportDialog] = useState<{ playerId: string } | null>(null)

  const { data: match, isLoading, error } = useQuery({
    queryKey: ['progress', 'match', partidaId],
    queryFn: () => progressApi.getMatch(partidaId!),
    enabled: !!partidaId
  })

  const allPlayerIds = match
    ? [...match.teamA.map((p) => p.playerId), ...match.teamB.map((p) => p.playerId)]
    : []

  const { data: publicPlayers } = useQuery({
    queryKey: ['accounts', 'public', allPlayerIds.sort().join(',')],
    queryFn: () => accountsApi.getPublicPlayers(allPlayerIds),
    enabled: allPlayerIds.length > 0
  })

  const getPlayerName = (playerId: string): string => {
    const player = publicPlayers?.find((p: PublicPlayer) => p.playerId === playerId)
    return player?.displayName ?? playerId
  }

  const handleReport = async (request: Parameters<ModerationApi['createReport']>[0]) => {
    await moderationApi.createReport(request)
  }

  if (isLoading) return <div className="page">{es.common.loading}</div>

  if (error) {
    const status = (error as { status?: number })?.status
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
    return (
      <div className="page">
        <div className="error-message" role="alert">
          {es.errors.unknown}
        </div>
      </div>
    )
  }

  if (!match) return <div className="page">{es.common.empty}</div>

  const renderTeam = (team: MatchPlayer[], teamName: 'A' | 'B') => (
    <div className="team">
      <h3>
        {es.lobby.team} {teamName} {match.winner === teamName && '🏆'}
      </h3>
      <table>
        <thead>
          <tr>
            <th>Jugador</th>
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
              <td>
                {player.ratingDelta !== null && player.ratingDelta !== undefined
                  ? `${player.ratingDelta > 0 ? '+' : ''}${player.ratingDelta}`
                  : '—'}
              </td>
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
          <strong>{es.matches.mode}:</strong> {match.mode}
        </p>
        <p>
          <strong>Fecha:</strong> {new Date(match.startedAt).toLocaleString()}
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
          onSubmit={handleReport}
          onClose={() => setReportDialog(null)}
        />
      )}
    </div>
  )
}
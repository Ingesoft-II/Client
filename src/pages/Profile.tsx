import { useQuery } from '@tanstack/react-query'
import { es } from '../i18n/es'
import { XpBar } from '../components/XpBar'
import { ApiError } from '../api/http'
import type { ProgressApi } from '../api/progress'

export interface ProfileProps {
  progressApi: ProgressApi
}

export function Profile({ progressApi }: ProfileProps) {
  const { data, isLoading, error } = useQuery({
    queryKey: ['progress', 'me'],
    queryFn: () => progressApi.me()
  })

  if (isLoading) {
    return (
      <div className="page" role="status" aria-live="polite">
        {es.common.loading}
      </div>
    )
  }

  if (error || !data) {
    const message = error instanceof ApiError && error.detail ? error.detail : es.errors.unknown
    return (
      <div className="page">
        <div className="error-message" role="alert">
          {message}
        </div>
      </div>
    )
  }

  return (
    <div className="page profile-page">
      <h1>{es.profile.title}</h1>

      <div className="profile-header">
        <div className="profile-rating">
          <span className="label">{es.profile.rating}</span>
          <span className="value">{data.rating}</span>
        </div>
        <XpBar level={data.level} xp={data.xp} />
      </div>

      <section className="profile-stats">
        <h2>{es.profile.stats}</h2>
        <dl className="stats-grid">
          <div>
            <dt>{es.profile.matches}</dt>
            <dd>{data.stats.matches}</dd>
          </div>
          <div>
            <dt>{es.profile.wins}</dt>
            <dd>{data.stats.wins}</dd>
          </div>
          <div>
            <dt>{es.profile.losses}</dt>
            <dd>{data.stats.losses}</dd>
          </div>
          <div>
            <dt>{es.profile.winRate}</dt>
            <dd>{data.stats.winRate}%</dd>
          </div>
          <div>
            <dt>{es.profile.kills}</dt>
            <dd>{data.stats.kills}</dd>
          </div>
          <div>
            <dt>{es.profile.deaths}</dt>
            <dd>{data.stats.deaths}</dd>
          </div>
          <div>
            <dt>{es.profile.assists}</dt>
            <dd>{data.stats.assists}</dd>
          </div>
          <div>
            <dt>{es.profile.kd}</dt>
            <dd>{data.stats.kd.toFixed(2)}</dd>
          </div>
        </dl>
      </section>
    </div>
  )
}
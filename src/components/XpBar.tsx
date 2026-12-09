import { es } from '../i18n/es'

export interface XpBarProps {
  level: number
  xp: number
}

export function xpForNextLevel(level: number): number {
  return 100 * level * level
}

export function xpProgress(level: number, xp: number): number {
  const required = xpForNextLevel(level)
  const current = xp % required
  return Math.min(100, Math.round((current / required) * 100))
}

export function XpBar({ level, xp }: XpBarProps) {
  const progress = xpProgress(level, xp)
  const required = xpForNextLevel(level)
  const current = xp % required

  return (
    <div className="xp-bar">
      <div className="xp-bar-label">
        <span>
          {es.profile.level} {level}
        </span>
        <span>
          {current} / {required} XP
        </span>
      </div>
      <div
        className="xp-bar-track"
        role="progressbar"
        aria-valuenow={progress}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={`${es.profile.xp} hacia ${es.profile.nextLevel}`}
      >
        <div className="xp-bar-fill" style={{ width: `${progress}%` }} />
      </div>
    </div>
  )
}
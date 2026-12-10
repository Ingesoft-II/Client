import { useEffect, useState } from 'react'
import { es } from '../i18n/es'
import { createLobbyStore, type LobbyState, type LobbyStore } from '../components/LobbyStore'
import { createLatencyMeasurer, measureLatencyMs } from '../api/health'
import { useAuth } from '../auth/useAuth'
import type { MatchmakingApi } from '../api/matchmaking'
import type { GameMode, MatchPlayer, Region } from '../api/types'
import styles from './Lobby.module.css'

const REGIONS: Region[] = ['sa-east', 'na-east', 'eu-west']

export interface LobbyProps {
  matchmakingApi: MatchmakingApi
}

function formatElapsed(totalSec: number): string {
  const min = Math.floor(totalSec / 60)
  const sec = totalSec % 60
  return `${min}:${sec.toString().padStart(2, '0')}`
}

function statusText(state: LobbyState): string {
  switch (state) {
    case 'SEARCHING':
      return es.lobby.searching
    case 'MATCHED':
      return es.lobby.matched
    case 'CANCELLED':
      return es.lobby.cancelled
    case 'EXPIRED':
      return es.lobby.expired
    default:
      return es.lobby.title
  }
}

export function Lobby({ matchmakingApi }: LobbyProps) {
  const { player } = useAuth()
  const [store] = useState<LobbyStore>(() => createLobbyStore(matchmakingApi))
  const [state, setState] = useState(store.getState())
  const [mode, setMode] = useState<GameMode>('RANKED')
  const [region, setRegion] = useState<Region>('sa-east')
  const [latencyMs, setLatencyMs] = useState<number | null>(null)
  const [copyFeedback, setCopyFeedback] = useState<'ok' | 'ko' | null>(null)

  useEffect(() => {
    const unsubscribe = store.subscribe(setState)
    void store.checkActiveMatch()
    void measureLatencyMs(createLatencyMeasurer()).then(setLatencyMs)
    return () => {
      unsubscribe()
      store.dispose()
    }
  }, [store])

  const handleSearch = () => {
    void store.startSearch({
      mode,
      region,
      latencyMs: latencyMs ?? 0,
      members: player ? [player.playerId] : undefined
    })
  }

  const handleCancel = () => {
    void store.cancelSearch()
  }

  const handleBackToIdle = () => {
    setCopyFeedback(null)
    store.reset()
  }

  const handleCopyConnection = async () => {
    const server = state.ticket?.server
    if (!server) return
    const data = `${server.host}:${server.port}|${server.token}`
    try {
      await navigator.clipboard.writeText(data)
      setCopyFeedback('ok')
    } catch {
      setCopyFeedback('ko')
    }
  }

  const renderTeam = (team: MatchPlayer[] | undefined, label: string) => (
    <div className={styles.team}>
      <h3>{label}</h3>
      <ul className={styles.teamList}>
        {(team ?? []).map((member) => (
          <li key={member.playerId}>{member.playerId}</li>
        ))}
      </ul>
    </div>
  )

  return (
    <div className={styles.page}>
      <h1>{es.lobby.title}</h1>

      {/* Estado del lobby anunciado a lectores de pantalla */}
      <p aria-live="polite" aria-atomic="true" className={styles.meta}>
        <span data-testid="lobby-state">{statusText(state.lobbyState)}</span>
      </p>

      {/* Banner de reconexión (RF_10) */}
      {state.activeMatch && (
        <div className={styles.banner} role="status" data-testid="active-match-banner">
          <strong className={styles.bannerTitle}>{es.lobby.activeMatchBanner}</strong>
          <p className={styles.bannerDetail}>
            {es.lobby.match}: {state.activeMatch.partidaId} · {es.lobby.map}:{' '}
            {state.activeMatch.map}
            {state.activeMatch.server && (
              <>
                {' · '}
                {es.lobby.host}:{' '}
                {state.activeMatch.server.host}:{state.activeMatch.server.port}
              </>
            )}
          </p>
        </div>
      )}

      {state.error && (
        <p className={styles.error} role="alert" data-testid="lobby-error">
          {state.error}
        </p>
      )}

      {state.lobbyState === 'IDLE' && (
        <section className={styles.panel}>
          <div className={styles.controls}>
            <label className={styles.field}>
              {es.lobby.modeLabel}
              <select
                value={mode}
                onChange={(event) => setMode(event.target.value as GameMode)}
              >
                <option value="RANKED">{es.lobby.modeRanked}</option>
                <option value="ARCADE">{es.lobby.modeArcade}</option>
              </select>
            </label>

            <label className={styles.field}>
              {es.lobby.regionLabel}
              <select
                value={region}
                onChange={(event) => setRegion(event.target.value as Region)}
              >
                {REGIONS.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            </label>

            <span className={styles.meta} data-testid="lobby-latency">
              {latencyMs === null
                ? es.lobby.latencyMeasuring
                : `${es.lobby.latency}: ${latencyMs} ${es.lobby.ms}`}
            </span>
          </div>

          <div className={styles.actions}>
            <button onClick={handleSearch} className="btn-primary" data-testid="lobby-search">
              {es.lobby.search}
            </button>
          </div>
        </section>
      )}

      {state.lobbyState === 'SEARCHING' && (
        <section className={styles.panel} aria-live="polite">
          <p className={styles.status}>{es.lobby.searching}</p>
          <p className={styles.timer} data-testid="lobby-timer">
            <span className={styles.timerLabel}>{es.lobby.waitTime}</span>
            {formatElapsed(state.elapsedSec)}
          </p>
          {state.unstableConnection && (
            <p className={styles.warning} data-testid="lobby-unstable">
              {es.lobby.connectionUnstable}
            </p>
          )}
          {state.ticket && (
            <p className={styles.meta} data-testid="lobby-ticket">
              {es.lobby.ticket}: {state.ticket.ticketId} · {es.lobby.modeLabel}:{' '}
              {state.ticket.mode} · {es.lobby.regionLabel}: {state.ticket.region}
            </p>
          )}
          <div className={styles.actions}>
            <button onClick={handleCancel} className="btn-secondary" data-testid="lobby-cancel">
              {es.lobby.cancel}
            </button>
          </div>
        </section>
      )}

      {state.lobbyState === 'MATCHED' && state.ticket && (
        <section className={styles.panel} role="status" data-testid="lobby-matched">
          <h2>{es.lobby.matched}</h2>
          <p className={styles.meta}>
            {es.lobby.match}: {state.ticket.partidaId} · {es.lobby.modeLabel}:{' '}
            {state.ticket.mode}
          </p>

          {state.ticket.server && (
            <div className={styles.connection}>
              <h3>{es.lobby.connectionData}</h3>
              <dl className={styles.connectionList}>
                <dt>{es.lobby.host}</dt>
                <dd data-testid="lobby-host">{state.ticket.server.host}</dd>
                <dt>{es.lobby.port}</dt>
                <dd data-testid="lobby-port">{state.ticket.server.port}</dd>
                <dt>{es.lobby.token}</dt>
                <dd data-testid="lobby-token">{state.ticket.server.token}</dd>
              </dl>
              <button onClick={() => void handleCopyConnection()} className="btn-secondary">
                {es.lobby.copyConnection}
              </button>
              {copyFeedback === 'ok' && <p className={styles.meta}>{es.lobby.copied}</p>}
              {copyFeedback === 'ko' && <p className={styles.error}>{es.lobby.copyFailed}</p>}
            </div>
          )}

          {state.activeMatch && (
            <div className={styles.teams}>
              {renderTeam(state.activeMatch.teamA, es.lobby.teamA)}
              {renderTeam(state.activeMatch.teamB, es.lobby.teamB)}
            </div>
          )}

          <div className={styles.actions}>
            <button onClick={handleBackToIdle} className="btn-primary">
              {es.lobby.backToIdle}
            </button>
          </div>
        </section>
      )}

      {(state.lobbyState === 'CANCELLED' || state.lobbyState === 'EXPIRED') && (
        <section className={styles.panel} role="status" data-testid="lobby-terminal">
          <p className={styles.status}>
            {state.lobbyState === 'EXPIRED' ? es.lobby.expired : es.lobby.cancelled}
          </p>
          <div className={styles.actions}>
            <button onClick={handleBackToIdle} className="btn-primary">
              {es.lobby.backToIdle}
            </button>
          </div>
        </section>
      )}
    </div>
  )
}
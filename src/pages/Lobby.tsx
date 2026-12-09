import { useEffect, useState } from 'react'
import { es } from '../i18n/es'
import { createLobbyStore, type LobbyStore } from '../components/LobbyStore'
import type { MatchmakingApi } from '../api/matchmaking'
import type { GameMode, Region } from '../api/types'

const REGIONS: Region[] = ['sa-east', 'na-east', 'eu-west']
const DEFAULT_LATENCY = 50

export interface LobbyProps {
  matchmakingApi: MatchmakingApi
}

export function Lobby({ matchmakingApi }: LobbyProps) {
  const [store] = useState<LobbyStore>(() => createLobbyStore(matchmakingApi))
  const [state, setState] = useState(store.getState())
  const [mode, setMode] = useState<GameMode>('RANKED')
  const [region, setRegion] = useState<Region>('sa-east')
  const [latencyMs] = useState(DEFAULT_LATENCY)

  useEffect(() => {
    const unsubscribe = store.subscribe(setState)
    void store.checkActiveMatch()
    return () => {
      unsubscribe()
      store.dispose()
    }
  }, [store])

  const handleSearch = () => {
    void store.startSearch({ mode, region, latencyMs, members: [] })
  }

  const handleCancel = () => {
    void store.cancelSearch()
  }

  const formatTime = (sec: number): string => {
    const min = Math.floor(sec / 60)
    const s = sec % 60
    return `${min}:${s.toString().padStart(2, '0')}`
  }

  return (
    <div className="page lobby-page">
      <h1>{es.lobby.title}</h1>

      {/* Banner de reconexión (RF_10) */}
      {state.activeMatch && (
        <div className="banner banner-info" role="status">
          <strong>{es.lobby.activeMatchBanner}</strong>
          <p>
            {es.lobby.map}: {state.activeMatch.map} · {es.lobby.host}:{' '}
            {state.activeMatch.server.host}:{state.activeMatch.server.port}
          </p>
        </div>
      )}

      {/* Controles de búsqueda (solo en IDLE) */}
      {state.lobbyState === 'IDLE' && (
        <div className="lobby-controls">
          <label>
            {es.lobby.modeLabel}
            <select
              value={mode}
              onChange={(e) => setMode(e.target.value as GameMode)}
            >
              <option value="RANKED">{es.lobby.modeRanked}</option>
              <option value="ARCADE">{es.lobby.modeArcade}</option>
            </select>
          </label>

          <label>
            {es.lobby.regionLabel}
            <select
              value={region}
              onChange={(e) => setRegion(e.target.value as Region)}
            >
              {REGIONS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </label>

          <button onClick={handleSearch} className="btn-primary">
            {es.lobby.search}
          </button>
        </div>
      )}

      {/* Estado SEARCHING */}
      {state.lobbyState === 'SEARCHING' && (
        <div className="lobby-searching" aria-live="polite">
          <p>{es.lobby.searching}</p>
          <p>
            {es.lobby.waitTime}: {formatTime(state.elapsedSec)}
          </p>
          {state.unstableConnection && (
            <p className="warning">{es.lobby.connectionUnstable}</p>
          )}
          <button onClick={handleCancel} className="btn-secondary">
            {es.lobby.cancelSearch}
          </button>
        </div>
      )}

      {/* Estado MATCHED */}
      {state.lobbyState === 'MATCHED' && state.ticket && (
        <div className="lobby-matched" role="status">
          <h2>{es.lobby.matched}</h2>
          {state.ticket.server && (
            <div className="connection-data">
              <p>
                {es.lobby.map}: {state.ticket.partidaId}
              </p>
              <p>
                {es.lobby.host}: {state.ticket.server.host}:{state.ticket.server.port}
              </p>
              <button
                onClick={() => {
                  const data = `${state.ticket?.server?.host}:${state.ticket?.server?.port}|${state.ticket?.server?.token}`
                  navigator.clipboard.writeText(data)
                  alert(es.lobby.copied)
                }}
                className="btn-secondary"
              >
                {es.lobby.copyConnection}
              </button>
            </div>
          )}
        </div>
      )}

      {/* Estado CANCELLED */}
      {state.lobbyState === 'CANCELLED' && (
        <div className="lobby-cancelled" role="status">
          <p>{es.lobby.cancelled}</p>
          <button onClick={store.reset} className="btn-primary">
            {es.common.back}
          </button>
        </div>
      )}

      {/* Estado EXPIRED */}
      {state.lobbyState === 'EXPIRED' && (
        <div className="lobby-expired" role="status">
          <p>{es.lobby.expired}</p>
          <button onClick={store.reset} className="btn-primary">
            {es.common.back}
          </button>
        </div>
      )}

      {/* Error */}
      {state.error && (
        <div className="error-message" role="alert">
          {state.error}
        </div>
      )}
    </div>
  )
}
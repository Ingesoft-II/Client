import type { MatchmakingApi } from '../api/matchmaking'
import type {
  ActiveMatchResponse,
  CreateTicketRequest,
  GameMode,
  Region,
  TicketResponse
} from '../api/types'

export type LobbyState = 'IDLE' | 'SEARCHING' | 'MATCHED' | 'CANCELLED' | 'EXPIRED'

export interface LobbyStoreState {
  lobbyState: LobbyState
  ticket: TicketResponse | null
  elapsedSec: number
  unstableConnection: boolean
  activeMatch: ActiveMatchResponse | null
  error: string | null
}

export interface LobbyStore {
  getState: () => LobbyStoreState
  subscribe: (listener: (state: LobbyStoreState) => void) => () => void
  startSearch: (request: Omit<CreateTicketRequest, 'members'> & { members?: string[] }) => Promise<void>
  cancelSearch: () => Promise<void>
  checkActiveMatch: () => Promise<void>
  reset: () => void
  dispose: () => void
}

const POLL_INTERVAL_MS = 1500
const UNSTABLE_POLL_INTERVAL_MS = 3000
const UNSTABLE_THRESHOLD = 3

const initialState = (): LobbyStoreState => ({
  lobbyState: 'IDLE',
  ticket: null,
  elapsedSec: 0,
  unstableConnection: false,
  activeMatch: null,
  error: null
})

export function createLobbyStore(
  api: Pick<MatchmakingApi, 'createTicket' | 'getTicket' | 'cancelTicket' | 'getActiveMatch'>,
  timerImpl: {
    setInterval: (fn: () => void, ms: number) => ReturnType<typeof setInterval>
    clearInterval: (id: ReturnType<typeof setInterval>) => void
  } = { setInterval: (fn, ms) => setInterval(fn, ms), clearInterval: (id) => clearInterval(id) }
): LobbyStore {
  let state = initialState()
  const listeners = new Set<(state: LobbyStoreState) => void>()

  let pollTimer: ReturnType<typeof setInterval> | null = null
  let elapsedTimer: ReturnType<typeof setInterval> | null = null
  let pollInterval = POLL_INTERVAL_MS
  let consecutiveErrors = 0

  const setState = (patch: Partial<LobbyStoreState>) => {
    state = { ...state, ...patch }
    listeners.forEach((listener) => listener(state))
  }

  const stopTimers = () => {
    if (pollTimer !== null) {
      timerImpl.clearInterval(pollTimer)
      pollTimer = null
    }
    if (elapsedTimer !== null) {
      timerImpl.clearInterval(elapsedTimer)
      elapsedTimer = null
    }
  }

  const startPolling = () => {
    stopTimers()
    pollInterval = state.unstableConnection ? UNSTABLE_POLL_INTERVAL_MS : POLL_INTERVAL_MS

    elapsedTimer = timerImpl.setInterval(() => {
      setState({ elapsedSec: state.elapsedSec + 1 })
    }, 1000)

    pollTimer = timerImpl.setInterval(() => {
      void pollTicket()
    }, pollInterval)
  }

  async function pollTicket() {
    if (state.lobbyState !== 'SEARCHING' || !state.ticket) return
    try {
      const ticket = await api.getTicket(state.ticket.ticketId)
      consecutiveErrors = 0
      if (state.unstableConnection) {
        setState({ unstableConnection: false })
        startPolling()
      }
      switch (ticket.state) {
        case 'MATCHED':
          stopTimers()
          setState({ lobbyState: 'MATCHED', ticket })
          break
        case 'EXPIRED':
          stopTimers()
          setState({ lobbyState: 'EXPIRED', ticket })
          break
        case 'CANCELLED':
          stopTimers()
          setState({ lobbyState: 'CANCELLED', ticket })
          break
        default:
          setState({ ticket })
      }
    } catch {
      consecutiveErrors += 1
      if (consecutiveErrors >= UNSTABLE_THRESHOLD && !state.unstableConnection) {
        setState({ unstableConnection: true })
        startPolling()
      }
    }
  }

  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },

    async startSearch(request) {
      if (state.lobbyState === 'SEARCHING') return
      const members = request.members ?? []
      try {
        const ticket = await api.createTicket({
          members,
          mode: request.mode as GameMode,
          region: request.region as Region,
          latencyMs: request.latencyMs
        })
        setState({
          lobbyState: 'SEARCHING',
          ticket,
          elapsedSec: 0,
          unstableConnection: false,
          error: null
        })
        consecutiveErrors = 0
        startPolling()
      } catch (error) {
        setState({
          lobbyState: 'IDLE',
          error: error instanceof Error ? error.message : 'Error al iniciar la búsqueda'
        })
      }
    },

    async cancelSearch() {
      if (!state.ticket || state.lobbyState !== 'SEARCHING') return
      try {
        await api.cancelTicket(state.ticket.ticketId)
        stopTimers()
        setState({ lobbyState: 'CANCELLED', ticket: null })
      } catch (error) {
        const status = (error as { status?: number })?.status
        if (status === 409 && state.ticket) {
          try {
            const ticket = await api.getTicket(state.ticket.ticketId)
            stopTimers()
            setState({
              lobbyState: ticket.state === 'MATCHED' ? 'MATCHED' : 'CANCELLED',
              ticket
            })
          } catch {
            stopTimers()
            setState({ lobbyState: 'CANCELLED', ticket: null })
          }
        } else {
          setState({
            error: error instanceof Error ? error.message : 'Error al cancelar la búsqueda'
          })
        }
      }
    },

    async checkActiveMatch() {
      try {
        const activeMatch = await api.getActiveMatch()
        setState({ activeMatch })
      } catch {
        setState({ activeMatch: null })
      }
    },

    reset() {
      stopTimers()
      consecutiveErrors = 0
      setState(initialState())
    },

    dispose() {
      stopTimers()
    }
  }
}
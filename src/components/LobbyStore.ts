import type { MatchmakingApi } from '../api/matchmaking'
import type { ActiveMatchResponse, CreateTicketRequest, TicketResponse } from '../api/types'

export type LobbyState = 'IDLE' | 'SEARCHING' | 'MATCHED' | 'CANCELLED' | 'EXPIRED'

export type LobbyNotice = 'MATCHED' | 'CANCELLED' | 'EXPIRED'

export interface LobbyStoreState {
  lobbyState: LobbyState
  ticket: TicketResponse | null
  elapsedSec: number
  notice: LobbyNotice | null
  unstableConnection: boolean
  activeMatch: ActiveMatchResponse | null
  error: string | null
}

export interface LobbySearchRequest {
  members?: string[]
  mode: CreateTicketRequest['mode']
  region: CreateTicketRequest['region']
  latencyMs: number
}

export interface LobbyTimer {
  setInterval: (fn: () => void, ms: number) => unknown
  clearInterval: (id: unknown) => void
}

export interface LobbyStore {
  getState: () => LobbyStoreState
  subscribe: (listener: (state: LobbyStoreState) => void) => () => void
  startSearch: (request: LobbySearchRequest) => Promise<void>
  cancelSearch: () => Promise<void>
  checkActiveMatch: () => Promise<void>
  clearActiveMatch: () => void
  reset: () => void
  dispose: () => void
}

export interface LobbyStoreOptions {
  pollIntervalMs?: number
  unstablePollIntervalMs?: number
  unstableThreshold?: number
  timer?: LobbyTimer
}

const DEFAULT_POLL_INTERVAL_MS = 1500
const DEFAULT_UNSTABLE_POLL_INTERVAL_MS = 3000
const DEFAULT_UNSTABLE_THRESHOLD = 3
const DEFAULT_ELAPSED_INTERVAL_MS = 1000
const DEFAULT_MEMBERS: string[] = ['p-1']

const realTimer: LobbyTimer = {
  setInterval: (fn, ms) => setInterval(fn, ms),
  clearInterval: (id) => clearInterval(id as number)
}

const initialState = (): LobbyStoreState => ({
  lobbyState: 'IDLE',
  ticket: null,
  elapsedSec: 0,
  notice: null,
  unstableConnection: false,
  activeMatch: null,
  error: null
})

export function createLobbyStore(
  api: Pick<MatchmakingApi, 'createTicket' | 'getTicket' | 'cancelTicket' | 'getActiveMatch'>,
  options: LobbyStoreOptions = {}
): LobbyStore {
  const {
    pollIntervalMs = DEFAULT_POLL_INTERVAL_MS,
    unstablePollIntervalMs = DEFAULT_UNSTABLE_POLL_INTERVAL_MS,
    unstableThreshold = DEFAULT_UNSTABLE_THRESHOLD,
    timer = realTimer
  } = options

  let state = initialState()
  const listeners = new Set<(state: LobbyStoreState) => void>()

  let pollTimer: unknown = null
  let elapsedTimer: unknown = null
  let consecutiveErrors = 0
  let disposed = false

  const setState = (patch: Partial<LobbyStoreState>) => {
    state = { ...state, ...patch }
    listeners.forEach((listener) => listener(state))
  }

  const stopTimers = () => {
    if (pollTimer !== null) {
      timer.clearInterval(pollTimer)
      pollTimer = null
    }
    if (elapsedTimer !== null) {
      timer.clearInterval(elapsedTimer)
      elapsedTimer = null
    }
  }

  const startPolling = () => {
    stopTimers()
    elapsedTimer = timer.setInterval(() => {
      setState({ elapsedSec: state.elapsedSec + 1 })
    }, DEFAULT_ELAPSED_INTERVAL_MS)
    schedulePoll()
  }

  const schedulePoll = () => {
    if (pollTimer !== null) return
    const interval = state.unstableConnection ? unstablePollIntervalMs : pollIntervalMs
    pollTimer = timer.setInterval(() => {
      void pollTicket()
    }, interval)
  }

  const reschedulePoll = () => {
    if (pollTimer === null) return
    timer.clearInterval(pollTimer)
    pollTimer = null
    schedulePoll()
  }

  async function loadMatchDetails(partidaId: string | null): Promise<void> {
    if (partidaId === null || disposed) return
    try {
      const activeMatch = await api.getActiveMatch()
      if (disposed) return
      setState({ activeMatch })
    } catch {
    }
  }

  async function pollTicket() {
    if (disposed || state.lobbyState !== 'SEARCHING' || state.ticket === null) return
    const ticketId = state.ticket.ticketId
    let ticket: TicketResponse
    try {
      ticket = await api.getTicket(ticketId)
    } catch {
      consecutiveErrors += 1
      if (consecutiveErrors >= unstableThreshold && !state.unstableConnection) {
        setState({ unstableConnection: true })
        reschedulePoll()
      }
      return
    }

    consecutiveErrors = 0
    if (state.unstableConnection) {
      setState({ unstableConnection: false })
      reschedulePoll()
    }
    if (disposed || state.lobbyState !== 'SEARCHING' || state.ticket.ticketId !== ticketId) return

    switch (ticket.state) {
      case 'MATCHED':
        stopTimers()
        setState({ lobbyState: 'MATCHED', ticket, notice: 'MATCHED' })
        void loadMatchDetails(ticket.partidaId)
        break
      case 'EXPIRED':
        stopTimers()
        setState({ lobbyState: 'EXPIRED', ticket, notice: 'EXPIRED' })
        break
      case 'CANCELLED':
        stopTimers()
        setState({ lobbyState: 'CANCELLED', ticket, notice: 'CANCELLED' })
        break
      default:
        setState({ ticket })
    }
  }

  return {
    getState: () => state,

    subscribe(listener) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },

    async startSearch(request) {
      if (disposed || state.lobbyState !== 'IDLE') return
      const members = request.members ?? DEFAULT_MEMBERS
      let ticket: TicketResponse
      try {
        ticket = await api.createTicket({
          members,
          mode: request.mode,
          region: request.region,
          latencyMs: request.latencyMs
        })
      } catch (error) {
        if (disposed) return
        setState({
          lobbyState: 'IDLE',
          error: error instanceof Error ? error.message : String(error)
        })
        return
      }
      if (disposed) return
      consecutiveErrors = 0
      setState({
        lobbyState: 'SEARCHING',
        ticket,
        elapsedSec: 0,
        notice: null,
        unstableConnection: false,
        error: null
      })
      startPolling()
    },

    async cancelSearch() {
      if (disposed || state.lobbyState !== 'SEARCHING' || state.ticket === null) return
      const ticketId = state.ticket.ticketId
      stopTimers()
      let status: number | undefined
      try {
        await api.cancelTicket(ticketId)
      } catch (error) {
        status = (error as { status?: number } | undefined)?.status
        if (status !== 409) {
          if (disposed) return
          setState({
            lobbyState: 'SEARCHING',
            error: error instanceof Error ? error.message : String(error)
          })
          startPolling()
          return
        }
      }

      let ticket: TicketResponse | null = null
      try {
        ticket = await api.getTicket(ticketId)
      } catch {
        if (status === 409) ticket = null
      }
      if (disposed) return

      if (ticket !== null && ticket.state === 'MATCHED') {
        setState({ lobbyState: 'MATCHED', ticket, notice: 'MATCHED', error: null })
        void loadMatchDetails(ticket.partidaId)
        return
      }
      if (status === 409 && ticket !== null) {
        stopTimers()
        setState({
          lobbyState: ticket.state === 'EXPIRED' ? 'EXPIRED' : 'CANCELLED',
          ticket,
          notice: ticket.state === 'EXPIRED' ? 'EXPIRED' : 'CANCELLED',
          error: null
        })
        return
      }
      stopTimers()
      setState({ lobbyState: 'CANCELLED', ticket: null, notice: 'CANCELLED', error: null })
    },

    async checkActiveMatch() {
      try {
        const activeMatch = await api.getActiveMatch()
        if (disposed) return
        setState({ activeMatch })
      } catch {
        if (disposed) return
        setState({ activeMatch: null })
      }
    },

    clearActiveMatch() {
      setState({ activeMatch: null })
    },

    reset() {
      stopTimers()
      consecutiveErrors = 0
      setState({ ...initialState(), activeMatch: state.activeMatch })
    },

    dispose() {
      disposed = true
      stopTimers()
      listeners.clear()
    }
  }
}
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http as mswHttp, HttpResponse } from 'msw'
import { AuthContext, type AuthContextValue } from '../auth/AuthContext'
import { createHttp } from '../api/http'
import { createMatchmakingApi } from '../api/matchmaking'
import { createLobbyStore, type LobbyStore } from '../components/LobbyStore'
import { measureLatencyMs } from '../api/health'
import { Lobby } from '../pages/Lobby'
import { server } from '../mocks/server'
import type { MatchmakingApi } from '../api/matchmaking'
import type { ActiveMatchResponse, TicketResponse } from '../api/types'

const BASE = 'http://localhost:8080'
const API = '/api/v1'
const POLL_MS = 1500
const UNSTABLE_POLL_MS = 3000

const MATCHED_TICKET: TicketResponse = {
  ticketId: 't-1',
  state: 'MATCHED',
  mode: 'RANKED',
  region: 'sa-east',
  createdAt: '2026-12-09T20:00:00Z',
  partidaId: 'm-77',
  server: { host: '10.0.3.12', port: 27015, token: 'srv-token' }
}

const WAITING_TICKET: TicketResponse = {
  ...MATCHED_TICKET,
  state: 'WAITING',
  partidaId: null,
  server: null
}

function activeMatchFixture(): ActiveMatchResponse {
  return {
    partidaId: 'm-77',
    mode: 'RANKED',
    map: 'Bunker',
    region: 'sa-east',
    server: { host: '10.0.3.12', port: 27015, token: 'srv-token' },
    teamA: [{ playerId: 'p-1', kills: 0, deaths: 0, assists: 0, score: 0 }],
    teamB: [{ playerId: 'p-6', kills: 0, deaths: 0, assists: 0, score: 0 }]
  }
}

function createTestApi(overrides: Partial<MatchmakingApi> = {}): MatchmakingApi {
  const http = createHttp({
    baseUrl: BASE,
    getRefreshToken: () => 'mock-refresh-token',
    onSessionExpired: () => {}
  })
  http.tokens.setAccessToken('mock-access-token')
  return { ...createMatchmakingApi(http), ...overrides }
}

function createFakeClock() {
  const timers = new Map<number, { fn: () => void; ms: number }>()
  let nextId = 1

  return {
    setInterval(fn: () => void, ms: number): number {
      const id = nextId++
      timers.set(id, { fn, ms })
      return id
    },
    clearInterval(id: unknown): void {
      timers.delete(id as number)
    },
    async tick(times = 1, pollMs: number = POLL_MS): Promise<void> {
      for (let i = 0; i < times; i++) {
        const polls = [...timers.entries()].filter(([, entry]) => entry.ms === pollMs)
        for (const [id, entry] of polls) {
          if (timers.has(id)) await entry.fn()
        }
        await Promise.resolve()
        await Promise.resolve()
      }
    },
    periods(): number[] {
      return [...timers.values()].map((entry) => entry.ms).sort((a, b) => a - b)
    },
    hasPeriod(ms: number): boolean {
      return [...timers.values()].some((entry) => entry.ms === ms)
    },
    get size(): number {
      return timers.size
    }
  }
}

async function advance(ms: number): Promise<void> {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })
}

async function settle(): Promise<void> {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
}

const authValue: AuthContextValue = {
  player: { playerId: 'p-1', displayName: 'Kouzou', roles: ['PLAYER'] },
  isAuthenticated: true,
  isModerator: false,
  signIn: () => {},
  signOut: async () => {},
  restoreSession: async () => true,
  refreshTokens: async () => true
}

function stubNoActiveMatch(): void {
  server.use(
    mswHttp.get(`${BASE}${API}/matchmaking/players/me/active-match`, () => {
      return HttpResponse.json(
        { type: 'about:blank', title: 'Not Found', status: 404, detail: 'Sin partida activa' },
        { status: 404 }
      )
    })
  )
}

function renderLobby(api: MatchmakingApi) {
  return render(
    <AuthContext.Provider value={authValue}>
      <Lobby matchmakingApi={api} />
    </AuthContext.Provider>
  )
}

describe('Lobby: máquina de estados (LobbyStore)', () => {
  let clock: ReturnType<typeof createFakeClock>

  beforeEach(() => {
    clock = createFakeClock()
  })

  it('SEARCHING → MATCHED al sondear el ticket', async () => {
    const getTicket = vi.fn(async () => MATCHED_TICKET)
    const store = createLobbyStore(createTestApi({ getTicket }), { timer: clock })

    await store.startSearch({ mode: 'RANKED', region: 'sa-east', latencyMs: 42 })
    expect(store.getState().lobbyState).toBe('SEARCHING')
    expect(store.getState().ticket?.ticketId).toBe('t-1')

    await clock.tick()

    expect(getTicket).toHaveBeenCalledWith('t-1')
    expect(store.getState().lobbyState).toBe('MATCHED')
    expect(store.getState().ticket?.partidaId).toBe('m-77')
    expect(store.getState().notice).toBe('MATCHED')
    expect(clock.size).toBe(0)
    store.dispose()
  })

  it('sondea el ticket cada 1,5 s mientras sigue WAITING', async () => {
    const getTicket = vi.fn(async () => WAITING_TICKET)
    const store = createLobbyStore(createTestApi({ getTicket }), { timer: clock })

    await store.startSearch({ mode: 'ARCADE', region: 'eu-west', latencyMs: 30 })
    expect(clock.periods()).toContain(POLL_MS)

    await clock.tick(3)

    expect(getTicket).toHaveBeenCalledTimes(3)
    expect(store.getState().lobbyState).toBe('SEARCHING')
    store.dispose()
  })

  it('cancelar: DELETE y vuelta a CANCELLED', async () => {
    const cancelTicket = vi.fn(async () => undefined)
    const cancelled: TicketResponse = { ...WAITING_TICKET, state: 'CANCELLED' }
    const store = createLobbyStore(
      createTestApi({
        cancelTicket,
        getTicket: vi.fn(async () => cancelled)
      }),
      { timer: clock }
    )

    await store.startSearch({ mode: 'RANKED', region: 'sa-east', latencyMs: 42 })
    await store.cancelSearch()

    expect(cancelTicket).toHaveBeenCalledWith('t-1')
    expect(store.getState().lobbyState).toBe('CANCELLED')
    expect(store.getState().notice).toBe('CANCELLED')
    expect(clock.size).toBe(0)
    store.dispose()
  })

  it('cancelar con 409: el ciclo ya lo emparejó → MATCHED', async () => {
    const getTicket = vi.fn(async () => MATCHED_TICKET)
    const store = createLobbyStore(
      createTestApi({
        cancelTicket: vi.fn(async () => {
          throw Object.assign(new Error('conflicto'), { status: 409 })
        }),
        getTicket
      }),
      { timer: clock }
    )

    await store.startSearch({ mode: 'RANKED', region: 'sa-east', latencyMs: 42 })
    await store.cancelSearch()

    expect(getTicket).toHaveBeenCalledWith('t-1')
    expect(store.getState().lobbyState).toBe('MATCHED')
    expect(store.getState().ticket?.partidaId).toBe('m-77')
    expect(clock.size).toBe(0)
    store.dispose()
  })

  it('EXPIRED cuando el sondeo devuelve el ticket expirado', async () => {
    const expired: TicketResponse = { ...WAITING_TICKET, state: 'EXPIRED' }
    const store = createLobbyStore(
      createTestApi({
        getTicket: vi.fn(async () => expired)
      }),
      { timer: clock }
    )

    await store.startSearch({ mode: 'RANKED', region: 'sa-east', latencyMs: 42 })
    await clock.tick()

    expect(store.getState().lobbyState).toBe('EXPIRED')
    expect(store.getState().notice).toBe('EXPIRED')
    expect(clock.size).toBe(0)
    store.dispose()
  })

  it('tres errores de red seguidos → aviso «conexión inestable» y sondeo cada 3 s', async () => {
    const getTicket = vi.fn(async () => {
      throw new Error('network down')
    })
    const store = createLobbyStore(createTestApi({ getTicket }), { timer: clock })

    await store.startSearch({ mode: 'RANKED', region: 'sa-east', latencyMs: 42 })
    await clock.tick(2)
    expect(store.getState().unstableConnection).toBe(false)

    await clock.tick()

    expect(getTicket).toHaveBeenCalledTimes(3)
    expect(store.getState().unstableConnection).toBe(true)
    expect(store.getState().lobbyState).toBe('SEARCHING')
    expect(store.getState().ticket).not.toBeNull()
    expect(clock.hasPeriod(3000)).toBe(true)
    expect(clock.hasPeriod(1500)).toBe(false)
    store.dispose()
  })

  it('recupera la conexión al volver a responder el sondeo', async () => {
    let calls = 0
    const store = createLobbyStore(
      createTestApi({
        getTicket: vi.fn(async () => {
          calls += 1
          if (calls <= 3) throw new Error('network down')
          return WAITING_TICKET
        })
      }),
      { timer: clock }
    )

    await store.startSearch({ mode: 'RANKED', region: 'sa-east', latencyMs: 42 })
    await clock.tick(3)
    expect(store.getState().unstableConnection).toBe(true)
    await clock.tick(1, UNSTABLE_POLL_MS)

    expect(store.getState().unstableConnection).toBe(false)
    expect(store.getState().lobbyState).toBe('SEARCHING')
    expect(clock.hasPeriod(1500)).toBe(true)
    store.dispose()
  })

  it('reset vuelve a IDLE', async () => {
    const store = createLobbyStore(createTestApi(), { timer: clock })

    await store.startSearch({ mode: 'RANKED', region: 'sa-east', latencyMs: 42 })
    store.reset()

    expect(store.getState().lobbyState).toBe('IDLE')
    expect(store.getState().ticket).toBeNull()
    expect(store.getState().elapsedSec).toBe(0)
    expect(clock.size).toBe(0)
    store.dispose()
  })

  it('dispose detiene los temporizadores', async () => {
    const store = createLobbyStore(createTestApi(), { timer: clock })

    await store.startSearch({ mode: 'RANKED', region: 'sa-east', latencyMs: 42 })
    expect(clock.size).toBe(2)
    store.dispose()
    expect(clock.size).toBe(0)
  })

  it('startSearch con error deja IDLE con el mensaje', async () => {
    let store: LobbyStore | undefined
    await act(async () => {
      store = createLobbyStore(
        createTestApi({
          createTicket: vi.fn(async () => {
            throw Object.assign(new Error('jugador ocupado'), { status: 409 })
          })
        }),
        { timer: clock }
      )
      await store.startSearch({ mode: 'RANKED', region: 'sa-east', latencyMs: 42 })
    })

    expect(store?.getState().lobbyState).toBe('IDLE')
    expect(store?.getState().error).toContain('jugador ocupado')
    store?.dispose()
  })
})

describe('Lobby: reconexión (RF_10)', () => {
  it('active-match 200 muestra el banner «Tienes una partida en curso»', async () => {
    server.use(
      mswHttp.get(`${BASE}${API}/matchmaking/players/me/active-match`, () => {
        return HttpResponse.json(activeMatchFixture())
      })
    )

    renderLobby(createTestApi())

    await waitFor(() => {
      expect(screen.getByTestId('active-match-banner')).toBeInTheDocument()
    })
    expect(screen.getByTestId('active-match-banner')).toHaveTextContent(
      /tienes una partida en curso/i
    )
    expect(screen.getByTestId('active-match-banner')).toHaveTextContent(/m-77/)
  })

  it('active-match 404 no muestra el banner', async () => {
    server.use(
      mswHttp.get(`${BASE}${API}/matchmaking/players/me/active-match`, () => {
        return HttpResponse.json(
          { type: 'about:blank', title: 'Not Found', status: 404, detail: 'Sin partida activa' },
          { status: 404 }
        )
      })
    )

    renderLobby(createTestApi())

    await waitFor(() => {
      expect(screen.getByTestId('lobby-search')).toBeInTheDocument()
    })
    expect(screen.queryByTestId('active-match-banner')).not.toBeInTheDocument()
  })
})

describe('Lobby: página con temporizadores falsos', () => {
  beforeEach(() => {
    stubNoActiveMatch()
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new HttpResponse(JSON.stringify({ status: 'UP' }), { status: 200 }))
    )
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('muestra IDLE con los controles de modo y región', async () => {
    renderLobby(createTestApi())

    await settle()
    expect(screen.getByTestId('lobby-state')).toHaveTextContent(/lobby/i)
    expect(screen.getByLabelText(/modo/i)).toBeInTheDocument()
    expect(screen.getByLabelText(/región/i)).toBeInTheDocument()
    expect(screen.getByTestId('lobby-search')).toBeInTheDocument()
  })

  it('IDLE → SEARCHING con temporizador visible → MATCHED con datos de conexión', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    let calls = 0
    const api = createTestApi({
      getTicket: vi.fn(async () => {
        calls += 1
        return calls === 1 ? WAITING_TICKET : MATCHED_TICKET
      })
    })

    renderLobby(api)
    await settle()

    await user.click(screen.getByTestId('lobby-search'))
    await waitFor(() => expect(screen.getByTestId('lobby-cancel')).toBeInTheDocument())

    expect(screen.getByTestId('lobby-timer')).toHaveTextContent('0:00')

    await advance(2000)
    expect(screen.getByTestId('lobby-timer')).toHaveTextContent('0:02')

    await advance(1500)
    await waitFor(() => expect(screen.getByTestId('lobby-matched')).toBeInTheDocument())

    expect(screen.getByTestId('lobby-host')).toHaveTextContent('10.0.3.12')
    expect(screen.getByTestId('lobby-port')).toHaveTextContent('27015')
    expect(screen.getByTestId('lobby-token')).toHaveTextContent('srv-token')
  })

  it('cancelar con 409 al borrar el ticket: pasa a MATCHED con los datos de conexión', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    const cancelTicket = vi.fn(async () => {
      throw Object.assign(new Error('conflicto'), { status: 409 })
    })
    const api = createTestApi({
      createTicket: vi.fn(async () => WAITING_TICKET),
      cancelTicket,
      getTicket: vi.fn(async () => MATCHED_TICKET)
    })

    renderLobby(api)
    await settle()
    await user.click(screen.getByTestId('lobby-search'))
    await waitFor(() => expect(screen.getByTestId('lobby-ticket')).toBeInTheDocument())

    await act(async () => {
      screen.getByTestId('lobby-cancel').click()
    })

    expect(cancelTicket).toHaveBeenCalledWith('t-1')
    await waitFor(() => expect(screen.getByTestId('lobby-matched')).toBeInTheDocument())
    expect(screen.getByTestId('lobby-host')).toHaveTextContent('10.0.3.12')
  })

  it('el botón Cancelar borra el ticket y vuelve a los controles de búsqueda', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    const cancelTicket = vi.fn(async () => undefined)
    const cancelled: TicketResponse = { ...WAITING_TICKET, state: 'CANCELLED' }
    const api = createTestApi({
      createTicket: vi.fn(async () => WAITING_TICKET),
      cancelTicket,
      getTicket: vi.fn(async () => cancelled)
    })

    renderLobby(api)
    await settle()
    await user.click(screen.getByTestId('lobby-search'))
    await waitFor(() => expect(screen.getByTestId('lobby-ticket')).toBeInTheDocument())

    await act(async () => {
      screen.getByTestId('lobby-cancel').click()
    })

    expect(cancelTicket).toHaveBeenCalledWith('t-1')
    await waitFor(() => expect(screen.getByTestId('lobby-terminal')).toBeInTheDocument())
    expect(screen.getByTestId('lobby-terminal')).toHaveTextContent(/cancelada/i)
    expect(screen.queryByTestId('lobby-search')).not.toBeInTheDocument()
  })

  it('muestra la latencia medida contra el Gateway', async () => {
    renderLobby(createTestApi())

    await settle()
    await waitFor(() => {
      expect(screen.getByTestId('lobby-latency')).toHaveTextContent(/latencia: \d+ ms/i)
    })
  })

  it('copia los datos de conexión al portapapeles', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    const writeText = vi.fn(async () => undefined)
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true
    })

    const api = createTestApi({
      getTicket: vi.fn(async () => MATCHED_TICKET)
    })

    renderLobby(api)
    await settle()
    await user.click(screen.getByTestId('lobby-search'))
    await settle()
    await advance(1500)

    const copyButton = await screen.findByRole('button', { name: /copiar datos de conexión/i })
    await user.click(copyButton)

    expect(writeText).toHaveBeenCalledWith('10.0.3.12:27015|srv-token')
  })
})

describe('latencia: mediana de 3 mediciones de /actuator/health', () => {
  it('devuelve la mediana de las mediciones exitosas', async () => {
    const values = [40, 10, 25]
    let index = 0
    const latency = await measureLatencyMs({ measure: async () => values[index++] })
    expect(latency).toBe(25)
  })

  it('usa el valor por defecto 50 cuando todas las mediciones fallan', async () => {
    const latency = await measureLatencyMs({ measure: async () => null })
    expect(latency).toBe(50)
  })

  it('ignora las mediciones fallidas y promedia las dos centrales', async () => {
    const values: (number | null)[] = [60, null, 20]
    let index = 0
    const latency = await measureLatencyMs({ measure: async () => values[index++] })
    expect(latency).toBe(40)
  })
})
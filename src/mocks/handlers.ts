import { http, HttpResponse } from 'msw'
import type {
  AccountMe,
  ApplySanctionResponse,
  AuthResponse,
  CatalogItem,
  CreateReportRequest,
  CreateReportResponse,
  CreateTicketRequest,
  GoogleAuthRequest,
  GoogleAuthResponse,
  InventoryItem,
  MatchDetail,
  MatchSummary,
  PlayerProgress,
  PublicPlayerProgress,
  PurchaseRequest,
  PurchaseResponse,
  PublicPlayer,
  ReportDetail,
  TicketResponse,
  TwoFactorVerifyRequest
} from '../api/types'

const BASE = 'http://localhost:8080'
const API = '/api/v1'

let mockPlayer: AccountMe | null = null
let mockSessionPlayerId: string | null = null
let mockMatchParticipants: Set<string> = new Set(['p-1', 'p-2'])
let mockReportedPairs: Set<string> = new Set()
let mockReportCount = 0

export function resetMockState() {
  mockPlayer = null
  mockSessionPlayerId = null
  mockMatchParticipants = new Set(['p-1', 'p-2'])
  mockReportedPairs = new Set()
  mockReportCount = 0
}

export function setMockSessionPlayerId(playerId: string | null) {
  mockSessionPlayerId = playerId
}

export function setMockMatchParticipants(playerIds: string[]) {
  mockMatchParticipants = new Set(playerIds)
}

export function setMockReportedPairs(pairs: string[]) {
  mockReportedPairs = new Set(pairs)
}

export function setMockReportCount(count: number) {
  mockReportCount = count
}

function problem(status: number, type: string, title: string, detail: string) {
  return HttpResponse.json(
    { type, title, status, detail },
    { status, headers: { 'Content-Type': 'application/problem+json' } }
  )
}

export function setMockPlayer(player: AccountMe | null) {
  mockPlayer = player
}

const googleHandlers = [
  http.post(`${BASE}${API}/auth/google`, async ({ request }) => {
    const body = (await request.json()) as GoogleAuthRequest
    if (!body.idToken) {
      return HttpResponse.json(
        {
          type: 'about:blank',
          title: 'Bad Request',
          status: 400,
          detail: 'idToken es requerido'
        },
        { status: 400 }
      )
    }
    const response: GoogleAuthResponse = {
      challengeId: 'c-1',
      channel: 'EMAIL',
      expiresInSec: 300
    }
    return HttpResponse.json(response)
  }),

  http.post(`${BASE}${API}/auth/2fa/verify`, async ({ request }) => {
    const body = (await request.json()) as TwoFactorVerifyRequest
    if (body.code !== '123456') {
      return HttpResponse.json(
        {
          type: 'about:blank',
          title: 'Unauthorized',
          status: 401,
          detail: 'Código incorrecto'
        },
        { status: 401 }
      )
    }
    const response: AuthResponse = {
      accessToken: 'mock-access-token',
      refreshToken: 'mock-refresh-token',
      expiresInSec: 900,
      player: {
        playerId: 'p-1',
        displayName: 'TestPlayer',
        roles: ['PLAYER']
      }
    }
    return HttpResponse.json(response)
  }),

  http.post(`${BASE}${API}/auth/refresh`, async ({ request }) => {
    const body = (await request.json()) as { refreshToken: string }
    if (!body.refreshToken) {
      return HttpResponse.json(
        {
          type: 'about:blank',
          title: 'Bad Request',
          status: 400,
          detail: 'refreshToken es requerido'
        },
        { status: 400 }
      )
    }
    const response: AuthResponse = {
      accessToken: 'new-mock-access-token',
      refreshToken: 'new-mock-refresh-token',
      expiresInSec: 900,
      player: {
        playerId: 'p-1',
        displayName: 'TestPlayer',
        roles: ['PLAYER']
      }
    }
    return HttpResponse.json(response)
  }),

  http.post(`${BASE}${API}/auth/logout`, () => {
    return new HttpResponse(null, { status: 204 })
  }),

  http.get(`${BASE}${API}/accounts/me`, ({ request }) => {
    const auth = request.headers.get('authorization')
    if (!auth || !auth.startsWith('Bearer ')) {
      return HttpResponse.json(
        {
          type: 'about:blank',
          title: 'Unauthorized',
          status: 401,
          detail: 'Token no proporcionado'
        },
        { status: 401 }
      )
    }
    if (mockPlayer) {
      return HttpResponse.json(mockPlayer)
    }
    const response: AccountMe = {
      playerId: 'p-1',
      email: 'test@example.com',
      displayName: 'TestPlayer',
      roles: ['PLAYER'],
      status: 'ACTIVE',
      createdAt: '2026-01-01T00:00:00Z'
    }
    return HttpResponse.json(response)
  }),

  http.get(`${BASE}${API}/accounts/public`, ({ request }) => {
    const url = new URL(request.url)
    const ids = url.searchParams.get('ids')?.split(',') ?? []
    const players: PublicPlayer[] = ids.map((id) => ({
      playerId: id,
      displayName: `Player ${id}`
    }))
    return HttpResponse.json(players)
  })
]

export const healthHandlers = [
  http.get(`${BASE}/actuator/health`, () => {
    return HttpResponse.json({ status: 'UP' })
  })
]

const matchmakingHandlers = [
  http.post(`${BASE}${API}/matchmaking/tickets`, async ({ request }) => {
    const auth = request.headers.get('authorization')
    if (!auth) {
      return HttpResponse.json(
        {
          type: 'about:blank',
          title: 'Unauthorized',
          status: 401,
          detail: 'Token no proporcionado'
        },
        { status: 401 }
      )
    }
    const body = (await request.json()) as CreateTicketRequest
    const response: TicketResponse = {
      ticketId: 't-1',
      state: 'WAITING',
      mode: body.mode,
      region: body.region,
      createdAt: new Date().toISOString(),
      partidaId: null,
      server: null
    }
    return HttpResponse.json(response, { status: 202 })
  }),

  http.get(`${BASE}${API}/matchmaking/tickets/:ticketId`, ({ params }) => {
    const { ticketId } = params
    const response: TicketResponse = {
      ticketId: ticketId as string,
      state: 'WAITING',
      mode: 'RANKED',
      region: 'sa-east',
      createdAt: new Date().toISOString(),
      partidaId: null,
      server: null
    }
    return HttpResponse.json(response)
  }),

  http.delete(`${BASE}${API}/matchmaking/tickets/:ticketId`, () => {
    return new HttpResponse(null, { status: 204 })
  }),

  http.get(`${BASE}${API}/matchmaking/players/me/active-match`, ({ request }) => {
    const auth = request.headers.get('authorization')
    if (!auth) {
      return HttpResponse.json(
        {
          type: 'about:blank',
          title: 'Unauthorized',
          status: 401,
          detail: 'Token no proporcionado'
        },
        { status: 401 }
      )
    }
    return HttpResponse.json(
      {
        type: 'about:blank',
        title: 'Not Found',
        status: 404,
        detail: 'No hay partida activa'
      },
      { status: 404 }
    )
  })
]

const progressHandlers = [
  http.get(`${BASE}${API}/progress/me`, ({ request }) => {
    const auth = request.headers.get('authorization')
    if (!auth) {
      return HttpResponse.json(
        {
          type: 'about:blank',
          title: 'Unauthorized',
          status: 401,
          detail: 'Token no proporcionado'
        },
        { status: 401 }
      )
    }
    const response: PlayerProgress = {
      playerId: 'p-1',
      rating: 1500,
      level: 5,
      xp: 2500,
      stats: {
        matches: 100,
        wins: 60,
        losses: 40,
        kills: 1500,
        deaths: 1200,
        assists: 800,
        winRate: 60,
        kd: 1.25
      }
    }
    return HttpResponse.json(response)
  }),

  http.get(`${BASE}${API}/progress/players/:playerId`, ({ params, request }) => {
    const auth = request.headers.get('authorization')
    if (!auth) {
      return HttpResponse.json(
        {
          type: 'about:blank',
          title: 'Unauthorized',
          status: 401,
          detail: 'Token no proporcionado'
        },
        { status: 401 }
      )
    }
    const response: PublicPlayerProgress = {
      playerId: params.playerId as string,
      rating: 1200,
      level: 3,
      stats: {
        matches: 50,
        wins: 25,
        losses: 25,
        kills: 500,
        deaths: 400,
        assists: 200,
        winRate: 50,
        kd: 1.25
      }
    }
    return HttpResponse.json(response)
  }),

  http.get(`${BASE}${API}/progress/me/matches`, ({ request }) => {
    const auth = request.headers.get('authorization')
    if (!auth) {
      return HttpResponse.json(
        {
          type: 'about:blank',
          title: 'Unauthorized',
          status: 401,
          detail: 'Token no proporcionado'
        },
        { status: 401 }
      )
    }
    const url = new URL(request.url)
    const page = Number(url.searchParams.get('page') ?? '0')
    const size = Number(url.searchParams.get('size') ?? '20')
    const mode = url.searchParams.get('mode')

    const all: MatchSummary[] = [
      {
        partidaId: 'm-1',
        mode: 'RANKED',
        map: 'Bunker',
        playedAt: '2026-11-25T19:57:00Z',
        durationSec: 2690,
        result: 'WIN',
        team: 'A',
        kills: 21,
        deaths: 14,
        assists: 6,
        score: 2310,
        ratingBefore: 1510,
        ratingAfter: 1524,
        ratingDelta: 14
      },
      {
        partidaId: 'm-2',
        mode: 'ARCADE',
        map: 'Arena',
        playedAt: '2026-11-20T18:00:00Z',
        durationSec: 900,
        result: 'LOSS',
        team: 'B',
        kills: 12,
        deaths: 15,
        assists: 3,
        score: 1210,
        ratingBefore: null,
        ratingAfter: null,
        ratingDelta: null
      },
      {
        partidaId: 'm-3',
        mode: 'RANKED',
        map: 'Refinery',
        playedAt: '2026-11-18T20:30:00Z',
        durationSec: 2400,
        result: 'LOSS',
        team: 'A',
        kills: 17,
        deaths: 19,
        assists: 4,
        score: 1760,
        ratingBefore: 1500,
        ratingAfter: 1486,
        ratingDelta: -14
      }
    ]
    const filtered = mode ? all.filter((m) => m.mode === mode) : all
    const items = filtered.slice(page * size, page * size + size)
    const response = {
      items,
      page,
      size,
      total: filtered.length
    }
    return HttpResponse.json(response)
  }),

  http.get(`${BASE}${API}/progress/matches/:partidaId`, ({ params, request }) => {
    const auth = request.headers.get('authorization')
    if (!auth) {
      return HttpResponse.json(
        {
          type: 'about:blank',
          title: 'Unauthorized',
          status: 401,
          detail: 'Token no proporcionado'
        },
        { status: 401 }
      )
    }
    const response: MatchDetail = {
      partidaId: params.partidaId as string,
      mode: 'RANKED',
      map: 'Bunker',
      region: 'sa-east',
      startedAt: '2026-01-01T12:00:00Z',
      endedAt: '2026-01-01T12:30:00Z',
      winner: 'A',
      teamA: [],
      teamB: []
    }
    return HttpResponse.json(response)
  })
]

const shopHandlers = [
  http.get(`${BASE}${API}/shop/catalog`, ({ request }) => {
    const auth = request.headers.get('authorization')
    if (!auth) {
      return HttpResponse.json(
        {
          type: 'about:blank',
          title: 'Unauthorized',
          status: 401,
          detail: 'Token no proporcionado'
        },
        { status: 401 }
      )
    }
    const response = {
      items: [] as CatalogItem[],
      page: 0,
      size: 20,
      total: 0
    }
    return HttpResponse.json(response)
  }),

  http.get(`${BASE}${API}/shop/inventory`, ({ request }) => {
    const auth = request.headers.get('authorization')
    if (!auth) {
      return HttpResponse.json(
        {
          type: 'about:blank',
          title: 'Unauthorized',
          status: 401,
          detail: 'Token no proporcionado'
        },
        { status: 401 }
      )
    }
    const response: InventoryItem[] = []
    return HttpResponse.json(response)
  }),

  http.post(`${BASE}${API}/shop/purchases`, async ({ request }) => {
    const auth = request.headers.get('authorization')
    if (!auth) {
      return HttpResponse.json(
        {
          type: 'about:blank',
          title: 'Unauthorized',
          status: 401,
          detail: 'Token no proporcionado'
        },
        { status: 401 }
      )
    }
    const body = (await request.json()) as PurchaseRequest
    const response: PurchaseResponse = {
      purchaseId: 'pu-1',
      status: 'COMPLETED',
      itemId: body.itemId
    }
    return HttpResponse.json(response, { status: 201 })
  }),

  http.get(`${BASE}${API}/shop/purchases`, ({ request }) => {
    const auth = request.headers.get('authorization')
    if (!auth) {
      return HttpResponse.json(
        {
          type: 'about:blank',
          title: 'Unauthorized',
          status: 401,
          detail: 'Token no proporcionado'
        },
        { status: 401 }
      )
    }
    const response = {
      items: [] as PurchaseResponse[],
      page: 0,
      size: 20,
      total: 0
    }
    return HttpResponse.json(response)
  }),

  http.put(`${BASE}${API}/shop/inventory/equipped`, async ({ request }) => {
    const auth = request.headers.get('authorization')
    if (!auth) {
      return HttpResponse.json(
        {
          type: 'about:blank',
          title: 'Unauthorized',
          status: 401,
          detail: 'Token no proporcionado'
        },
        { status: 401 }
      )
    }
    await request.json()
    return new HttpResponse(null, { status: 204 })
  })
]

const moderationHandlers = [
  http.post(`${BASE}${API}/moderation/reports`, async ({ request }) => {
    const auth = request.headers.get('authorization')
    if (!auth) {
      return HttpResponse.json(
        {
          type: 'about:blank',
          title: 'Unauthorized',
          status: 401,
          detail: 'Token no proporcionado'
        },
        { status: 401 }
      )
    }
    const body = (await request.json()) as CreateReportRequest
    const reporterId = mockSessionPlayerId ?? 'p-1'

    if (!body.reason || body.reason.length === 0 || body.reason.length > 500) {
      return problem(
        422,
        'https://killerprotocol.dev/problems/motivo-invalido',
        'Motivo inválido',
        'El motivo debe tener entre 1 y 500 caracteres.'
      )
    }
    if (body.reportedPlayerId === reporterId) {
      return problem(
        422,
        'https://killerprotocol.dev/problems/auto-reporte',
        'Regla de negocio',
        'No puedes reportarte a ti mismo.'
      )
    }
    if (!mockMatchParticipants.has(body.reportedPlayerId) || !mockMatchParticipants.has(reporterId)) {
      return problem(
        422,
        'https://killerprotocol.dev/problems/no-compartieron-partida',
        'Regla de negocio',
        'Los jugadores no compartieron partida.'
      )
    }
    const pairKey = `${reporterId}:${body.reportedPlayerId}:${body.partidaId}`
    if (mockReportedPairs.has(pairKey)) {
      return problem(
        409,
        'https://killerprotocol.dev/problems/reporte-duplicado',
        'Conflicto',
        'Ya reportaste a este jugador en esta partida.'
      )
    }
    if (mockReportCount >= 10) {
      return problem(
        429,
        'https://killerprotocol.dev/problems/limite-reportes',
        'Límite de uso',
        'Máximo de 10 reportes por día alcanzado.'
      )
    }

    mockReportCount++
    mockReportedPairs.add(pairKey)
    const response: CreateReportResponse = {
      reportId: `r-${mockReportCount}`,
      status: 'OPEN'
    }
    return HttpResponse.json(response, { status: 201 })
  }),

  http.get(`${BASE}${API}/moderation/reports/mine`, ({ request }) => {
    const auth = request.headers.get('authorization')
    if (!auth) {
      return HttpResponse.json(
        {
          type: 'about:blank',
          title: 'Unauthorized',
          status: 401,
          detail: 'Token no proporcionado'
        },
        { status: 401 }
      )
    }
    const response = {
      items: [] as ReportDetail[],
      page: 0,
      size: 20,
      total: 0
    }
    return HttpResponse.json(response)
  }),

  http.get(`${BASE}${API}/moderation/reports`, ({ request }) => {
    const auth = request.headers.get('authorization')
    if (!auth) {
      return HttpResponse.json(
        {
          type: 'about:blank',
          title: 'Unauthorized',
          status: 401,
          detail: 'Token no proporcionado'
        },
        { status: 401 }
      )
    }
    const response = {
      items: [] as ReportDetail[],
      page: 0,
      size: 20,
      total: 0
    }
    return HttpResponse.json(response)
  }),

  http.get(`${BASE}${API}/moderation/reports/:reportId`, ({ params, request }) => {
    const auth = request.headers.get('authorization')
    if (!auth) {
      return HttpResponse.json(
        {
          type: 'about:blank',
          title: 'Unauthorized',
          status: 401,
          detail: 'Token no proporcionado'
        },
        { status: 401 }
      )
    }
    const response: ReportDetail = {
      reportId: params.reportId as string,
      reportedPlayerId: 'p-2',
      reporterPlayerId: 'p-1',
      partidaId: 'm-1',
      category: 'CHEAT',
      reason: 'Uso de aimbot',
      status: 'OPEN',
      createdAt: '2026-01-01T12:00:00Z',
      evidence: {
        antiCheatAlerts: [],
        otherReportsCount: 0,
        replayUrl: null
      },
      history: [],
      suggestedSanction: null
    }
    return HttpResponse.json(response)
  }),

  http.post(`${BASE}${API}/moderation/reports/:reportId/sanction`, async ({ request }) => {
    const auth = request.headers.get('authorization')
    if (!auth) {
      return HttpResponse.json(
        {
          type: 'about:blank',
          title: 'Unauthorized',
          status: 401,
          detail: 'Token no proporcionado'
        },
        { status: 401 }
      )
    }
    await request.json()
    const response: ApplySanctionResponse = {
      sanctionId: 's-1'
    }
    return HttpResponse.json(response, { status: 201 })
  }),

  http.post(`${BASE}${API}/moderation/reports/:reportId/dismiss`, async ({ request }) => {
    const auth = request.headers.get('authorization')
    if (!auth) {
      return HttpResponse.json(
        {
          type: 'about:blank',
          title: 'Unauthorized',
          status: 401,
          detail: 'Token no proporcionado'
        },
        { status: 401 }
      )
    }
    await request.json()
    return new HttpResponse(null, { status: 204 })
  })
]

export const handlers = [
  ...healthHandlers,
  ...googleHandlers,
  ...matchmakingHandlers,
  ...progressHandlers,
  ...shopHandlers,
  ...moderationHandlers
]
import { http, HttpResponse } from 'msw'
import type {
  AccountMe,
  ApplySanctionResponse,
  AuthResponse,
  CatalogItem,
  CreateReportRequest,
  CreateReportResponse,
  CreateTicketRequest,
  EquipRequest,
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
  ReportStatus,
  SanctionType,
  TicketResponse,
  TwoFactorVerifyRequest
} from '../api/types'

const BASE = 'http://localhost:8080'
const API = '/api/v1'

function defaultModerationReports(): ReportDetail[] {
  return [
    {
      reportId: 'r-1',
      reportedPlayerId: 'p-6',
      reporterPlayerId: 'p-1',
      partidaId: 'm-77',
      category: 'CHEAT',
      reason: 'Uso de aimbot en la segunda ronda.',
      status: 'OPEN',
      createdAt: '2026-12-09T19:12:02Z',
      evidence: {
        antiCheatAlerts: [
          {
            alertId: 'a-1',
            type: 'AIMBOT',
            confidence: 0.93,
            detectedAt: '2026-12-09T19:14:10Z'
          }
        ],
        otherReportsCount: 2,
        replayUrl: null
      },
      history: [
        {
          sanctionId: 's-0',
          type: 'WARNING',
          reason: 'Chat ofensivo',
          appliedAt: '2026-11-20T18:30:00Z'
        }
      ],
      suggestedSanction: { type: 'SUSPENSION', durationHours: 48 }
    },
    {
      reportId: 'r-2',
      reportedPlayerId: 'p-3',
      reporterPlayerId: 'p-2',
      partidaId: 'm-77',
      category: 'ABUSIVE_CHAT',
      reason: 'Insultos constantes en el chat de equipo.',
      status: 'RESOLVED',
      createdAt: '2026-12-08T17:40:00Z',
      evidence: { antiCheatAlerts: [], otherReportsCount: 0, replayUrl: null },
      history: [],
      suggestedSanction: { type: 'WARNING', durationHours: null }
    },
    {
      reportId: 'r-3',
      reportedPlayerId: 'p-4',
      reporterPlayerId: 'p-5',
      partidaId: 'm-88',
      category: 'GRIEFING',
      reason: 'Destruia vehiculos aliados a proposito.',
      status: 'DISMISSED',
      createdAt: '2026-12-07T15:05:00Z',
      evidence: { antiCheatAlerts: [], otherReportsCount: 1, replayUrl: null },
      history: [],
      suggestedSanction: null
    }
  ]
}

let mockReports: ReportDetail[] = defaultModerationReports()
let mockResolvedReports: Set<string> = new Set()
let mockSanctionCount = 1
let mockModeratorToken = 'mock-moderator-token'

let mockPlayer: AccountMe | null = null
let mockSessionPlayerId: string | null = null
let mockMatchParticipants: Set<string> = new Set(['p-1', 'p-2'])
let mockReportedPairs: Set<string> = new Set()
let mockReportCount = 0

// ── Estado de tienda (H8.7): catálogo, posesión, equipamiento e idempotencia ──
function defaultCatalog(): CatalogItem[] {
  return [
    {
      itemId: 'skin-neon-01',
      name: 'Skin Neón',
      type: 'SKIN',
      rarity: 'RARE',
      priceCents: 499,
      currency: 'USD',
      unlockLevel: null,
      previewUrl: null,
      owned: false
    },
    {
      itemId: 'skin-oro-02',
      name: 'Skin Oro',
      type: 'SKIN',
      rarity: 'LEGENDARY',
      priceCents: 1200,
      currency: 'USD',
      unlockLevel: 7,
      previewUrl: null,
      owned: false
    },
    {
      itemId: 'emote-salute',
      name: 'Emote Saludo',
      type: 'EMOTE',
      rarity: 'COMMON',
      priceCents: 150,
      currency: 'USD',
      unlockLevel: null,
      previewUrl: null,
      owned: false
    },
    {
      itemId: 'battle-pass-s1',
      name: 'Pase de Batalla S1',
      type: 'BATTLE_PASS',
      rarity: 'EPIC',
      priceCents: 950,
      currency: 'USD',
      unlockLevel: null,
      previewUrl: null,
      owned: false
    }
  ]
}

let mockCatalog: CatalogItem[] = defaultCatalog()
let mockInventory: InventoryItem[] = [
  {
    itemId: 'skin-default',
    name: 'Skin Recruta',
    type: 'SKIN',
    rarity: 'COMMON',
    acquiredAt: '2026-01-01T00:00:00Z',
    source: 'DEFAULT',
    equipped: true
  }
]
let mockIdempotencyStore: Map<string, PurchaseResponse> = new Map()

export function setMockInventoryEmpty() {
  mockInventory = []
}

export function resetMockState() {
  mockPlayer = null
  mockSessionPlayerId = null
  mockMatchParticipants = new Set(['p-1', 'p-2'])
  mockReportedPairs = new Set()
  mockReportCount = 0
  mockReports = defaultModerationReports()
  mockResolvedReports = new Set()
  mockSanctionCount = 1
  mockCatalog = defaultCatalog()
  mockInventory = [
    {
      itemId: 'skin-default',
      name: 'Skin Recruta',
      type: 'SKIN',
      rarity: 'COMMON',
      acquiredAt: '2026-01-01T00:00:00Z',
      source: 'DEFAULT',
      equipped: true
    }
  ]
  mockIdempotencyStore = new Map()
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

export function setMockReports(reports: ReportDetail[]) {
  mockReports = reports
}

export function setMockModeratorToken(token: string | null) {
  mockModeratorToken = token ?? 'mock-moderator-token'
}

function isMockModeratorRequest(auth: string): boolean {
  return auth === `Bearer ${mockModeratorToken}`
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
    const url = new URL(request.url)
    const type = url.searchParams.get('type')
    const page = Number(url.searchParams.get('page') ?? '0')
    const size = Math.min(Number(url.searchParams.get('size') ?? '20'), 100)
    const filtered = type ? mockCatalog.filter((item) => item.type === type) : mockCatalog
    const start = page * size
    const items = filtered.slice(start, start + size).map((item) => ({
      ...item,
      owned: item.owned || mockInventory.some((i) => i.itemId === item.itemId)
    }))
    return HttpResponse.json({
      items,
      page,
      size,
      total: filtered.length
    })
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
    return HttpResponse.json(mockInventory)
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
    const idempotencyKey = request.headers.get('idempotency-key')

    if (idempotencyKey && mockIdempotencyStore.has(idempotencyKey)) {
      const replay = mockIdempotencyStore.get(idempotencyKey) as PurchaseResponse
      return HttpResponse.json(replay, { status: 201 })
    }

    const item = mockCatalog.find((i) => i.itemId === body.itemId)
    if (!item) {
      return problem(
        404,
        'https://killerprotocol.dev/problems/item-no-encontrado',
        'No encontrado',
        'El ítem solicitado no existe en el catálogo.'
      )
    }

    if (body.paymentMethodToken === 'tok_declined') {
      return problem(
        402,
        'https://killerprotocol.dev/problems/pago-rechazado',
        'Pago rechazado',
        'La pasarela rechazó el pago.'
      )
    }
    if (body.paymentMethodToken === 'tok_timeout') {
      return problem(
        503,
        'https://killerprotocol.dev/problems/pasarela-no-disponible',
        'Servicio no disponible',
        'La pasarela de pagos no respondió. Intenta de nuevo.'
      )
    }

    if (item.unlockLevel !== null) {
      return problem(
        422,
        'https://killerprotocol.dev/problems/item-bloqueado-por-nivel',
        'Regla de negocio',
        `El ítem se desbloquea en el nivel ${item.unlockLevel}.`
      )
    }
    if (mockInventory.some((i) => i.itemId === item.itemId)) {
      return problem(
        409,
        'https://killerprotocol.dev/problems/articulo-ya-poseido',
        'Conflicto',
        'Ya posees este artículo.'
      )
    }

    const purchaseId = `pu-${mockIdempotencyStore.size + 1}`
    const response: PurchaseResponse = {
      purchaseId,
      status: 'COMPLETED',
      itemId: item.itemId
    }
    if (idempotencyKey) {
      mockIdempotencyStore.set(idempotencyKey, response)
    }
    mockCatalog = mockCatalog.map((i) => (i.itemId === item.itemId ? { ...i, owned: true } : i))
    mockInventory = [
      ...mockInventory,
      {
        itemId: item.itemId,
        name: item.name,
        type: item.type,
        rarity: item.rarity,
        acquiredAt: new Date().toISOString(),
        source: 'PURCHASE',
        equipped: false
      }
    ]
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
    const url = new URL(request.url)
    const page = Number(url.searchParams.get('page') ?? '0')
    const size = Math.min(Number(url.searchParams.get('size') ?? '20'), 100)
    const all: PurchaseResponse[] = [...mockIdempotencyStore.values()]
    return HttpResponse.json({
      items: all.slice(page * size, page * size + size),
      page,
      size,
      total: all.length
    })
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
    const body = (await request.json()) as EquipRequest
    const item = mockInventory.find((i) => i.itemId === body.itemId)
    if (!item) {
      return problem(
        409,
        'https://killerprotocol.dev/problems/articulo-no-poseido',
        'Conflicto',
        'No puedes equipar un artículo que no posees.'
      )
    }
    mockInventory = mockInventory.map((i) => {
      if (i.itemId === body.itemId) return { ...i, equipped: true }
      if (i.type === item.type) return { ...i, equipped: false }
      return i
    })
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
      return problem(401, 'about:blank', 'Unauthorized', 'Token no proporcionado')
    }
    const reporterId = mockSessionPlayerId ?? 'p-1'
    const items = mockReports.filter((r) => r.reporterPlayerId === reporterId)
    return HttpResponse.json({ items, page: 0, size: 20, total: items.length })
  }),

  http.get(`${BASE}${API}/moderation/reports`, ({ request }) => {
    const auth = request.headers.get('authorization')
    if (!auth) {
      return problem(401, 'about:blank', 'Unauthorized', 'Token no proporcionado')
    }
    const isModerator = isMockModeratorRequest(auth)
    if (!isModerator) {
      return problem(403, 'about:blank', 'Forbidden', 'Tu rol no tiene permiso para esta operación.')
    }
    const url = new URL(request.url)
    const page = Number(url.searchParams.get('page') ?? '0')
    const size = Math.min(Number(url.searchParams.get('size') ?? '20'), 100)
    const status = url.searchParams.get('status') as ReportStatus | null
    const reportedPlayerId = url.searchParams.get('reportedPlayerId')

    let items = [...mockReports]
    if (status) items = items.filter((r) => r.status === status)
    if (reportedPlayerId) items = items.filter((r) => r.reportedPlayerId === reportedPlayerId)

    const start = page * size
    const pageItems = items.slice(start, start + size)
    return HttpResponse.json({
      items: pageItems,
      page,
      size,
      total: items.length
    })
  }),

  http.get(`${BASE}${API}/moderation/reports/:reportId`, ({ params, request }) => {
    const auth = request.headers.get('authorization')
    if (!auth) {
      return problem(401, 'about:blank', 'Unauthorized', 'Token no proporcionado')
    }
    const isModerator = isMockModeratorRequest(auth)
    if (!isModerator) {
      return problem(403, 'about:blank', 'Forbidden', 'Tu rol no tiene permiso para esta operación.')
    }
    const report = mockReports.find((r) => r.reportId === params.reportId)
    if (!report) {
      return problem(404, 'about:blank', 'Not Found', 'No existe el reporte solicitado.')
    }
    return HttpResponse.json(report)
  }),

  http.post(`${BASE}${API}/moderation/reports/:reportId/sanction`, async ({ request, params }) => {
    const auth = request.headers.get('authorization')
    if (!auth) {
      return problem(401, 'about:blank', 'Unauthorized', 'Token no proporcionado')
    }
    const isModerator = isMockModeratorRequest(auth)
    if (!isModerator) {
      return problem(403, 'about:blank', 'Forbidden', 'Tu rol no tiene permiso para esta operación.')
    }
    const reportId = params.reportId as string
    const report = mockReports.find((r) => r.reportId === reportId)
    if (!report) {
      return problem(404, 'about:blank', 'Not Found', 'No existe el reporte solicitado.')
    }
    if (report.status !== 'OPEN') {
      return problem(
        409,
        'https://killerprotocol.dev/problems/reporte-yá-resuelto',
        'Conflicto',
        'El reporte ya fue resuelto.'
      )
    }
    const body = (await request.json()) as { type: SanctionType; durationHours: number | null; reason: string }
    if (!body.type || !body.reason) {
      return problem(
        422,
        'https://killerprotocol.dev/problems/sancion-invalida',
        'Regla de negocio',
        'El tipo y el motivo de la sanción son requeridos.'
      )
    }
    const sanctionId = `s-${mockSanctionCount++}`
    report.status = 'RESOLVED'
    mockResolvedReports.add(reportId)
    const response: ApplySanctionResponse = { sanctionId }
    return HttpResponse.json(response, { status: 201 })
  }),

  http.post(`${BASE}${API}/moderation/reports/:reportId/dismiss`, async ({ request, params }) => {
    const auth = request.headers.get('authorization')
    if (!auth) {
      return problem(401, 'about:blank', 'Unauthorized', 'Token no proporcionado')
    }
    const isModerator = isMockModeratorRequest(auth)
    if (!isModerator) {
      return problem(403, 'about:blank', 'Forbidden', 'Tu rol no tiene permiso para esta operación.')
    }
    const reportId = params.reportId as string
    const report = mockReports.find((r) => r.reportId === reportId)
    if (!report) {
      return problem(404, 'about:blank', 'Not Found', 'No existe el reporte solicitado.')
    }
    if (report.status !== 'OPEN') {
      return problem(
        409,
        'https://killerprotocol.dev/problems/reporte-yá-resuelto',
        'Conflicto',
        'El reporte ya fue resuelto.'
      )
    }
    const body = (await request.json()) as { reason: string }
    if (!body.reason || body.reason.trim().length === 0) {
      return problem(
        422,
        'https://killerprotocol.dev/problems/motivo-invalido',
        'Regla de negocio',
        'El motivo del descarte es requerido.'
      )
    }
    report.status = 'DISMISSED'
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
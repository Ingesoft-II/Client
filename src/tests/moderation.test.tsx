import { describe, expect, it, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { http as mswHttp } from 'msw'
import { ModerationQueue } from '../pages/ModerationQueue'
import { ModerationDetail } from '../pages/ModerationDetail'
import { RequireRole } from '../auth/RequireRole'
import { createHttp } from '../api/http'
import { createModerationApi } from '../api/moderation'
import { server } from '../mocks/server'
import { resetMockState, setMockModeratorToken } from '../mocks/handlers'
import type { PlayerInfo, ReportDetail } from '../api/types'
import { AuthContext } from '../auth/AuthContext'

const BASE = 'http://localhost:8080'
const API = '/api/v1'

function problem(status: number, type: string, title: string, detail: string) {
  return {
    type,
    title,
    status,
    detail,
    headers: { 'Content-Type': 'application/problem+json' }
  }
}

function createApis(accessToken = 'mock-access-token') {
  const http = createHttp({
    baseUrl: BASE,
    getRefreshToken: () => 'mock-refresh-token',
    onSessionExpired: () => {}
  })
  http.tokens.setAccessToken(accessToken)
  return { http, moderationApi: createModerationApi(http) }
}

function renderPage(ui: React.ReactElement, route = '/moderation') {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } }
  })
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[route]}>
        <Routes>
          <Route path="/moderation" element={ui} />
          <Route path="/moderation/reports/:reportId" element={ui} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  )
}

function reportFixture(overrides: Partial<ReportDetail> = {}): ReportDetail {
  return {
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
    history: [],
    suggestedSanction: { type: 'SUSPENSION', durationHours: 48 },
    ...overrides
  }
}

describe('ModerationQueue · cola de reportes (H8.8 · RF_08)', () => {
  beforeEach(() => {
    resetMockState()
    setMockModeratorToken('mock-moderator-token')
  })

  it('muestra la cola con filtro por estado', async () => {
    const user = userEvent.setup()
    const { moderationApi } = createApis('mock-moderator-token')

    renderPage(<ModerationQueue moderationApi={moderationApi} />)

    expect(await screen.findByRole('table')).toBeInTheDocument()
    expect(screen.getByText('r-1')).toBeInTheDocument()

    await user.selectOptions(screen.getByLabelText(/filtrar por estado/i), 'RESOLVED')

    await waitFor(() => {
      expect(screen.queryByText('r-1')).not.toBeInTheDocument()
    })
    expect(screen.getByText('r-2')).toBeInTheDocument()
  })

  it('muestra el estado vacío cuando la cola no tiene reportes', async () => {
    const { moderationApi } = createApis('mock-moderator-token')
    server.use(
      mswHttp.get(`${BASE}${API}/moderation/reports`, () => {
        return Response.json({ items: [], page: 0, size: 20, total: 0 })
      })
    )

    renderPage(<ModerationQueue moderationApi={moderationApi} />)

    await screen.findByRole('heading', { name: /cola de reportes/i })
    await waitFor(() => {
      expect(screen.getByText('No hay elementos para mostrar.')).toBeInTheDocument()
    })
  })

  it('muestra error de acceso denegado (403) si el token no es de moderador', async () => {
    const { moderationApi } = createApis('token-jugador-normal')

    renderPage(<ModerationQueue moderationApi={moderationApi} />)

    expect(
      await screen.findByRole('alert')
    ).toHaveTextContent('No tienes permiso para acceder a este panel.')
  })
})

describe('ModerationDetail · sanción prellenada y 409 (H8.8 · RF_08)', () => {
  beforeEach(() => {
    resetMockState()
    setMockModeratorToken('mock-moderator-token')
  })

  it('prellena la sanción con suggestedSanction del reporte', async () => {
    const { moderationApi } = createApis('mock-moderator-token')
    server.use(
      mswHttp.get(`${BASE}${API}/moderation/reports/:reportId`, ({ params }) => {
        const report = params.reportId === 'r-1' ? reportFixture() : null
        if (!report) {
          return Response.json(problem(404, 'about:blank', 'Not Found', 'No existe el reporte.'))
        }
        return Response.json(report)
      })
    )

    renderPage(<ModerationDetail moderationApi={moderationApi} />, '/moderation/reports/r-1')

    expect(await screen.findByLabelText(/tipo de sanción/i)).toHaveValue('SUSPENSION')
    expect(screen.getByLabelText(/duración \(horas\)/i)).toHaveValue(48)
    expect(screen.getByText(/Sanción sugerida/i)).toBeInTheDocument()
    expect(screen.getByText(/48h/)).toBeInTheDocument()
  })

  it('muestra la evidencia del reporte (alertas, otros reportes, historial)', async () => {
    const { moderationApi } = createApis('mock-moderator-token')
    server.use(
      mswHttp.get(`${BASE}${API}/moderation/reports/:reportId`, () => {
        return Response.json(
          reportFixture({
            history: [
              {
                sanctionId: 's-0',
                type: 'WARNING',
                reason: 'Chat ofensivo',
                appliedAt: '2026-11-20T18:30:00Z'
              }
            ]
          })
        )
      })
    )

    renderPage(<ModerationDetail moderationApi={moderationApi} />, '/moderation/reports/r-1')

    expect(await screen.findByText(/Alertas anti-cheat/i)).toBeInTheDocument()
    expect(screen.getByText(/AIMBOT/)).toBeInTheDocument()
    expect(screen.getByText(/93%/)).toBeInTheDocument()
    expect(screen.getByText(/Otros reportes:/).parentElement).toHaveTextContent('2')
    expect(screen.getByText(/Historial de sanciones/i)).toBeInTheDocument()
    expect(screen.getByText(/Advertencia — Chat ofensivo/)).toBeInTheDocument()
  })

  it('solicita confirmación antes de sancionar y aplica la sanción', async () => {
    const user = userEvent.setup()
    const { moderationApi } = createApis('mock-moderator-token')
    let sanctioned = false

    server.use(
      mswHttp.post(`${BASE}${API}/moderation/reports/:reportId/sanction`, async ({ request }) => {
        sanctioned = true
        const body = (await request.json()) as { type: string; durationHours: number | null; reason: string }
        expect(body).toEqual({ type: 'SUSPENSION', durationHours: 48, reason: 'Aimbot confirmado' })
        return Response.json({ sanctionId: 's-1' }, { status: 201 })
      })
    )

    renderPage(<ModerationDetail moderationApi={moderationApi} />, '/moderation/reports/r-1')
    await screen.findByLabelText(/tipo de sanción/i)

    await user.type(screen.getByLabelText(/motivo de la sanción/i), 'Aimbot confirmado')
    await user.click(screen.getByRole('button', { name: /aplicar sanción/i }))

    expect(await screen.findByRole('dialog')).toBeInTheDocument()
    expect(screen.getByText(/¿Estás seguro de aplicar esta sanción\?/)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /^confirmar$/i }))

    await waitFor(() => expect(sanctioned).toBe(true))
  })

  it('mapea 409 «el reporte ya fue resuelto»', async () => {
    const user = userEvent.setup()
    const { moderationApi } = createApis('mock-moderator-token')

    server.use(
      mswHttp.post(`${BASE}${API}/moderation/reports/:reportId/sanction`, () => {
        return Response.json(
          {
            type: 'https://killerprotocol.dev/problems/reporte-ya-resuelto',
            title: 'Conflicto',
            status: 409,
            detail: 'El reporte ya fue resuelto.'
          },
          { status: 409, headers: { 'Content-Type': 'application/problem+json' } }
        )
      })
    )

    renderPage(<ModerationDetail moderationApi={moderationApi} />, '/moderation/reports/r-1')
    await screen.findByLabelText(/tipo de sanción/i)

    await user.type(screen.getByLabelText(/motivo de la sanción/i), 'Aimbot confirmado')
    await user.click(screen.getByRole('button', { name: /aplicar sanción/i }))
    await user.click(await screen.findByRole('button', { name: /^confirmar$/i }))

    expect(await screen.findByRole('alert')).toHaveTextContent('El reporte ya fue resuelto.')
  })

  it('descarta el reporte tras confirmar', async () => {
    const user = userEvent.setup()
    const { moderationApi } = createApis('mock-moderator-token')
    let dismissed = false

    server.use(
      mswHttp.post(`${BASE}${API}/moderation/reports/:reportId/dismiss`, async ({ request }) => {
        dismissed = true
        const body = (await request.json()) as { reason: string }
        expect(body.reason).toBe('Falso positivo')
        return new Response(null, { status: 204 })
      })
    )

    renderPage(<ModerationDetail moderationApi={moderationApi} />, '/moderation/reports/r-1')
    await screen.findByLabelText(/tipo de sanción/i)

    await user.type(screen.getByLabelText(/motivo de la sanción/i), 'Falso positivo')
    await user.click(screen.getByRole('button', { name: /descartar reporte/i }))

    expect(await screen.findByRole('dialog')).toBeInTheDocument()
    expect(screen.getByText(/¿Estás seguro de descartar este reporte\?/)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /^confirmar$/i }))

    await waitFor(() => expect(dismissed).toBe(true))
  })
})

describe('RequireRole · oculta el panel a quien no es moderador (H8.8)', () => {
  beforeEach(() => {
    resetMockState()
  })

  function renderWithAuth(isModerator: boolean) {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false, gcTime: 0 } }
    })
    const player: PlayerInfo = isModerator
      ? { playerId: 'mod-1', displayName: 'Moderador', roles: ['PLAYER', 'MODERATOR'] }
      : { playerId: 'p-1', displayName: 'Jugador', roles: ['PLAYER'] }

    return render(
      <QueryClientProvider client={queryClient}>
        <AuthContext.Provider
          value={{
            player,
            isAuthenticated: true,
            isModerator,
            signIn: () => {},
            signOut: async () => {},
            restoreSession: async () => false,
            refreshTokens: async () => false
          }}
        >
          <MemoryRouter initialEntries={['/moderation']}>
            <Routes>
              <Route
                path="/moderation"
                element={
                  <RequireRole role="MODERATOR">
                    <div>Panel de moderación</div>
                  </RequireRole>
                }
              />
              <Route path="*" element={<div>Lobby</div>} />
            </Routes>
          </MemoryRouter>
        </AuthContext.Provider>
      </QueryClientProvider>
    )
  }

  it('no renderiza la ruta de moderación para un jugador sin rol MODERATOR', async () => {
    renderWithAuth(false)

    expect(await screen.findByText('Lobby')).toBeInTheDocument()
    expect(screen.queryByText('Panel de moderación')).not.toBeInTheDocument()
  })

  it('renderiza la ruta de moderación para un moderador', async () => {
    renderWithAuth(true)

    expect(await screen.findByText('Panel de moderación')).toBeInTheDocument()
  })
})
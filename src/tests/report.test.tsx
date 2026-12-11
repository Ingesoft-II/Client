import { describe, expect, it, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { http as mswHttp } from 'msw'
import { ReportDialog, mapReportError } from '../components/ReportDialog'
import { MatchDetail } from '../pages/MatchDetail'
import { ApiError, createHttp } from '../api/http'
import { createProgressApi } from '../api/progress'
import { createAccountsApi } from '../api/accounts'
import { createModerationApi } from '../api/moderation'
import { server } from '../mocks/server'
import { resetMockState, setMockSessionPlayerId, setMockMatchParticipants } from '../mocks/handlers'
import type { CreateReportRequest } from '../api/types'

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

function createApis() {
  const http = createHttp({
    baseUrl: BASE,
    getRefreshToken: () => 'mock-refresh-token',
    onSessionExpired: () => {}
  })
  http.tokens.setAccessToken('mock-access-token')
  return {
    progressApi: createProgressApi(http),
    accountsApi: createAccountsApi(http),
    moderationApi: createModerationApi(http)
  }
}

function renderDialog(onSubmit: (request: CreateReportRequest) => Promise<void>) {
  const onClose = () => {}
  return render(
    <ReportDialog
      partidaId="m-77"
      reportedPlayerId="p-6"
      reportedPlayerName="Player p-6"
      onSubmit={onSubmit}
      onClose={onClose}
    />
  )
}

describe('ReportDialog · mapeo de errores (H8.6 · RF_07)', () => {
  beforeEach(() => {
    resetMockState()
  })

  it('envía el reporte y cierra el diálogo al tener éxito (201)', async () => {
    const user = userEvent.setup()
    const submitted: CreateReportRequest[] = []
    let closed = false

    renderDialog(async (request) => {
      submitted.push(request)
      closed = true
    })

    const reason = screen.getByLabelText(/motivo/i)
    await user.type(reason, 'Usaba aimbot en la segunda ronda')
    await user.click(screen.getByRole('button', { name: /enviar reporte/i }))

    await waitFor(() => expect(closed).toBe(true))
    expect(submitted).toHaveLength(1)
    expect(submitted[0]).toEqual({
      reportedPlayerId: 'p-6',
      partidaId: 'm-77',
      category: 'CHEAT',
      reason: 'Usaba aimbot en la segunda ronda'
    })
  })

  it('permite elegir la categoría', async () => {
    const user = userEvent.setup()
    const submitted: CreateReportRequest[] = []

    renderDialog(async (request) => {
      submitted.push(request)
    })

    await user.selectOptions(screen.getByLabelText(/categoría/i), 'GRIEFING')
    const reason = screen.getByLabelText(/motivo/i)
    await user.type(reason, 'Destruía vehículos aliados a propósito')
    await user.click(screen.getByRole('button', { name: /enviar reporte/i }))

    await waitFor(() => expect(submitted).toHaveLength(1))
    expect(submitted[0].category).toBe('GRIEFING')
  })

  it('deshabilita el envío con motivo vacío', async () => {
    renderDialog(async () => {})
    expect(screen.getByRole('button', { name: /enviar reporte/i })).toBeDisabled()
  })

  it('mapea 422 auto-reporte a «No puedes reportarte a ti mismo»', () => {
    const err = new ApiError({
      status: 422,
      title: 'Regla de negocio',
      type: 'https://killerprotocol.dev/problems/auto-reporte',
      detail: 'No puedes reportarte a ti mismo.'
    })
    expect(mapReportError(err)).toBe('No puedes reportarte a ti mismo.')
  })

  it('mapea 422 no-compartieron-partida a «No compartieron partida»', () => {
    const err = new ApiError({
      status: 422,
      title: 'Regla de negocio',
      type: 'https://killerprotocol.dev/problems/no-compartieron-partida',
      detail: 'Los jugadores no compartieron partida.'
    })
    expect(mapReportError(err)).toBe('No compartieron partida.')
  })

  it('mapea 409 a «Ya reportaste a este jugador en esta partida»', () => {
    const err = new ApiError({
      status: 409,
      title: 'Conflicto',
      type: 'https://killerprotocol.dev/problems/reporte-duplicado',
      detail: 'Ya reportaste a este jugador en esta partida.'
    })
    expect(mapReportError(err)).toBe('Ya reportaste a este jugador en esta partida.')
  })

  it('mapea 429 a «Límite diario de reportes alcanzado»', () => {
    const err = new ApiError({
      status: 429,
      title: 'Límite de uso',
      type: 'https://killerprotocol.dev/problems/limite-reportes',
      detail: 'Máximo de 10 reportes por día.'
    })
    expect(mapReportError(err)).toBe('Límite diario de reportes alcanzado.')
  })

  it('muestra el error en el diálogo cuando la API responde 409', async () => {
    const user = userEvent.setup()
    server.use(
      mswHttp.post(`${BASE}${API}/moderation/reports`, () => {
        const { headers, ...body } = problem(
          409,
          'https://killerprotocol.dev/problems/reporte-duplicado',
          'Conflicto',
          'Ya reportaste a este jugador en esta partida.'
        )
        return new Response(JSON.stringify(body), { status: 409, headers })
      })
    )

    renderDialog(async () => {
      const { moderationApi } = createApis()
      await moderationApi.createReport({
        reportedPlayerId: 'p-6',
        partidaId: 'm-77',
        category: 'CHEAT',
        reason: 'x'.repeat(10)
      })
    })

    const reason = screen.getByLabelText(/motivo/i)
    await user.type(reason, 'Motivo de prueba')
    await user.click(screen.getByRole('button', { name: /enviar reporte/i }))

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Ya reportaste a este jugador en esta partida.'
      )
    })
  })
})

describe('Reporte desde el detalle de partida (H8.6)', () => {
  beforeEach(() => {
    resetMockState()
    setMockSessionPlayerId('p-1')
    setMockMatchParticipants(['p-1', 'p-6'])
  })

  const matchDetail = {
    partidaId: 'm-77',
    mode: 'RANKED' as const,
    map: 'Bunker',
    region: 'sa-east',
    startedAt: '2026-11-25T19:12:10Z',
    endedAt: '2026-11-25T19:57:00Z',
    winner: 'A' as const,
    teamA: [{ playerId: 'p-1', kills: 21, deaths: 14, assists: 6, score: 2310, ratingDelta: 14 }],
    teamB: [{ playerId: 'p-6', kills: 17, deaths: 19, assists: 4, score: 1760, ratingDelta: -14 }]
  }

  function renderDetail() {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false, gcTime: 0 } }
    })
    const { progressApi, accountsApi, moderationApi } = createApis()
    return render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={['/matches/m-77']}>
          <Routes>
            <Route
              path="/matches/:partidaId"
              element={
                <MatchDetail
                  progressApi={progressApi}
                  accountsApi={accountsApi}
                  moderationApi={moderationApi}
                />
              }
            />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    )
  }

  it('abre el diálogo desde el detalle y muestra el toast de éxito', async () => {
    const user = userEvent.setup()
    server.use(
      mswHttp.get(`${BASE}${API}/progress/matches/:partidaId`, () =>
        new Response(JSON.stringify(matchDetail), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        })
      ),
      mswHttp.post(`${BASE}${API}/moderation/reports`, async ({ request }) => {
        const body = (await request.json()) as CreateReportRequest
        expect(body.reportedPlayerId).toBe('p-6')
        expect(body.partidaId).toBe('m-77')
        return new Response(JSON.stringify({ reportId: 'r-1', status: 'OPEN' }), {
          status: 201,
          headers: { 'Content-Type': 'application/json' }
        })
      })
    )

    renderDetail()

    // Hay un botón «Reportar jugador» por cada jugador; se usa el del equipo contrario (p-6).
    const reportButtons = await screen.findAllByRole('button', { name: /reportar jugador/i })
    const teamBButton = reportButtons[1]
    await user.click(teamBButton)

    const dialog = await screen.findByRole('dialog')
    expect(dialog).toBeInTheDocument()

    const reason = screen.getByLabelText(/motivo/i)
    await user.type(reason, 'Aimbot evidente')
    await user.click(screen.getByRole('button', { name: /enviar reporte/i }))

    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent('Reporte enviado.')
    })
  })

  it('muestra el error 422 «no compartieron partida» en el diálogo', async () => {
    const user = userEvent.setup()
    server.use(
      mswHttp.get(`${BASE}${API}/progress/matches/:partidaId`, () =>
        new Response(JSON.stringify(matchDetail), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        })
      ),
      mswHttp.post(`${BASE}${API}/moderation/reports`, () => {
        const { headers, ...body } = problem(
          422,
          'https://killerprotocol.dev/problems/no-compartieron-partida',
          'Regla de negocio',
          'Los jugadores no compartieron partida.'
        )
        return new Response(JSON.stringify(body), { status: 422, headers })
      })
    )

    renderDetail()

    const reportButtons = await screen.findAllByRole('button', { name: /reportar jugador/i })
    await user.click(reportButtons[1])

    const reason = await screen.findByLabelText(/motivo/i)
    await user.type(reason, 'Algo sospechoso')
    await user.click(screen.getByRole('button', { name: /enviar reporte/i }))

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('No compartieron partida.')
    })
  })

})
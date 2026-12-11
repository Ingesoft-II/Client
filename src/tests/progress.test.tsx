import { describe, expect, it } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { http as mswHttp, HttpResponse } from 'msw'
import { Profile } from '../pages/Profile'
import { Matches } from '../pages/Matches'
import { MatchDetail } from '../pages/MatchDetail'
import { createProgressApi } from '../api/progress'
import { createAccountsApi } from '../api/accounts'
import { createModerationApi } from '../api/moderation'
import { createHttp } from '../api/http'
import { server } from '../mocks/server'
import type { MatchDetail as MatchDetailData, MatchSummary } from '../api/types'

const BASE = 'http://localhost:8080'
const API = '/api/v1'

const rankedMatch: MatchSummary = {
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
}

const arcadeMatch: MatchSummary = {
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
}

function matchDetailFixture(): MatchDetailData {
  return {
    partidaId: 'm-77',
    mode: 'RANKED',
    map: 'Bunker',
    region: 'sa-east',
    startedAt: '2026-11-25T19:12:10Z',
    endedAt: '2026-11-25T19:57:00Z',
    winner: 'A',
    teamA: [{ playerId: 'p-1', kills: 21, deaths: 14, assists: 6, score: 2310, ratingDelta: 14 }],
    teamB: [{ playerId: 'p-6', kills: 17, deaths: 19, assists: 4, score: 1760, ratingDelta: -14 }]
  }
}

function renderPage(ui: React.ReactElement, route = '/') {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } }
  })
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[route]}>
        <Routes>
          <Route path="/" element={ui} />
          <Route path="/matches/:partidaId" element={ui} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  )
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

describe('Perfil (H8.5 · RF_09)', () => {
  it('muestra rating, nivel, barra de XP y estadísticas', async () => {
    const { progressApi } = createApis()
    renderPage(<Profile progressApi={progressApi} />)

    expect(await screen.findByText('Rating')).toBeInTheDocument()
    // 1500 aparece dos veces (rating y bajas); se usa getAllByText.
    expect(screen.getAllByText('1500')).toHaveLength(2)
    expect(screen.getByText(/Nivel 5/)).toBeInTheDocument()
    expect(screen.getByRole('progressbar')).toBeInTheDocument()
    expect(screen.getByText('Victorias')).toBeInTheDocument()
    expect(screen.getByText('60%')).toBeInTheDocument()
    expect(screen.getByText('1.25')).toBeInTheDocument()
  })
})

describe('Historial (H8.5 · RF_11)', () => {
  it('lista las partidas con paginación y salta a la página 2', async () => {
    const all: MatchSummary[] = Array.from({ length: 21 }, (_, i) => ({
      ...rankedMatch,
      partidaId: `m-${i}`,
      result: i % 2 === 0 ? 'WIN' : 'LOSS'
    }))
    server.use(
      mswHttp.get(`${BASE}${API}/progress/me/matches`, ({ request }) => {
        const url = new URL(request.url)
        const page = Number(url.searchParams.get('page') ?? '0')
        const size = Number(url.searchParams.get('size') ?? '20')
        const items = all.slice(page * size, page * size + size)
        return HttpResponse.json({ items, page, size, total: all.length })
      })
    )
    const { progressApi } = createApis()
    renderPage(<Matches progressApi={progressApi} />)

    expect(await screen.findByText('m-0')).toBeInTheDocument()
    expect(screen.getByText('m-19')).toBeInTheDocument()
    expect(screen.queryByText('m-20')).not.toBeInTheDocument()
    expect(screen.getByText(/Página 1 de 2/)).toBeInTheDocument()

    await userEvent.click(screen.getByLabelText('Siguiente'))

    expect(await screen.findByText('m-20')).toBeInTheDocument()
    expect(screen.queryByText('m-0')).not.toBeInTheDocument()
    expect(screen.getByText(/Página 2 de 2/)).toBeInTheDocument()
  })

  it('el filtro de modo consulta solo las partidas del modo elegido y vuelve a la página 0', async () => {
    let arcadeCalls = 0
    server.use(
      mswHttp.get(`${BASE}${API}/progress/me/matches`, ({ request }) => {
        const url = new URL(request.url)
        const mode = url.searchParams.get('mode')
        if (mode === 'ARCADE') {
          arcadeCalls++
          return HttpResponse.json({ items: [arcadeMatch], page: 0, size: 20, total: 1 })
        }
        return HttpResponse.json({
          items: [rankedMatch, arcadeMatch],
          page: 0,
          size: 20,
          total: 2
        })
      })
    )
    const { progressApi } = createApis()
    renderPage(<Matches progressApi={progressApi} />)

    expect(await screen.findByText('m-1')).toBeInTheDocument()
    expect(screen.getByText('m-2')).toBeInTheDocument()

    await userEvent.selectOptions(screen.getByLabelText(/Filtrar por modo/), 'ARCADE')

    await waitFor(() => expect(arcadeCalls).toBe(1))
    expect(await screen.findByText('m-2')).toBeInTheDocument()
    expect(screen.queryByText('m-1')).not.toBeInTheDocument()
  })

  it('muestra el estado vacío cuando no hay partidas', async () => {
    server.use(
      mswHttp.get(`${BASE}${API}/progress/me/matches`, () =>
        HttpResponse.json({ items: [], page: 0, size: 20, total: 0 })
      )
    )
    const { progressApi } = createApis()
    renderPage(<Matches progressApi={progressApi} />)

    expect(await screen.findByText('No hay elementos para mostrar.')).toBeInTheDocument()
  })
})

describe('Detalle de partida (H8.5)', () => {
  it('muestra ambos equipos y resuelve los nombres con una sola llamada (máx. 20 ids)', async () => {
    let publicCalls = 0
    let requestedIds = ''
    server.use(
      mswHttp.get(`${BASE}${API}/progress/matches/:partidaId`, () =>
        HttpResponse.json(matchDetailFixture())
      ),
      mswHttp.get(`${BASE}${API}/accounts/public`, ({ request }) => {
        publicCalls++
        const url = new URL(request.url)
        requestedIds = url.searchParams.get('ids') ?? ''
        const ids = requestedIds.split(',')
        return HttpResponse.json(ids.map((id) => ({ playerId: id, displayName: `Player ${id}` })))
      })
    )
    const { progressApi, accountsApi, moderationApi } = createApis()
    renderPage(
      <MatchDetail
        progressApi={progressApi}
        accountsApi={accountsApi}
        moderationApi={moderationApi}
      />,
      '/matches/m-77'
    )

    expect(await screen.findByText('Player p-1')).toBeInTheDocument()
    expect(screen.getByText('Player p-6')).toBeInTheDocument()
    expect(publicCalls).toBe(1)
    expect(requestedIds.split(',')).toHaveLength(2)
    expect(screen.getByText(/Bunker/)).toBeInTheDocument()
  })

  it('muestra «No participaste en esta partida» cuando el detalle responde 403', async () => {
    server.use(
      mswHttp.get(`${BASE}${API}/progress/matches/:partidaId`, () =>
        HttpResponse.json(
          {
            type: 'https://killerprotocol.dev/problems/acceso-denegado',
            title: 'Prohibido',
            status: 403,
            detail: 'No participaste en esta partida'
          },
          { status: 403, headers: { 'Content-Type': 'application/problem+json' } }
        )
      )
    )
    const { progressApi, accountsApi, moderationApi } = createApis()
    renderPage(
      <MatchDetail
        progressApi={progressApi}
        accountsApi={accountsApi}
        moderationApi={moderationApi}
      />,
      '/matches/m-77'
    )

    expect(
      await screen.findByText('No participaste en esta partida.')
    ).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Volver' })).toBeInTheDocument()
  })
})
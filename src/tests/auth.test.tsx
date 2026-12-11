import { describe, expect, it, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { http as mswHttp, HttpResponse } from 'msw'
import { AuthProvider } from '../auth/AuthProvider'
import { Login } from '../pages/Login'
import { TwoFactor } from '../pages/TwoFactor'
import { RequireAuth } from '../auth/RequireAuth'
import { createHttp } from '../api/http'
import { createAuthApi } from '../api/auth'
import { createAccountsApi } from '../api/accounts'
import { server } from '../mocks/server'
import { resetMockState } from '../mocks/handlers'
import { useAuth } from '../auth/useAuth'

const BASE = 'http://localhost:8080'

function renderWithAuth(initialRoute = '/login') {
  const http = createHttp({
    baseUrl: BASE,
    getRefreshToken: () => sessionStorage.getItem('kp.refreshToken'),
    onSessionExpired: () => {}
  })
  const authApi = createAuthApi(http)
  const accountsApi = createAccountsApi(http)

  function ProtectedPage() {
    const { player, signOut } = useAuth()
    return (
      <div>
        <span data-testid="player-name">{player?.displayName}</span>
        <button onClick={() => void signOut()}>logout</button>
      </div>
    )
  }

  return render(
    <MemoryRouter initialEntries={[initialRoute]}>
      <AuthProvider http={http} authApi={authApi} accountsApi={accountsApi}>
        <Routes>
          <Route path="/login" element={<Login authApi={authApi} />} />
          <Route path="/2fa" element={<TwoFactor authApi={authApi} />} />
          <Route
            path="/lobby"
            element={
              <RequireAuth>
                <ProtectedPage />
              </RequireAuth>
            }
          />
        </Routes>
      </AuthProvider>
    </MemoryRouter>
  )
}

describe('Flujo de autenticación (H8.3)', () => {
  beforeEach(() => {
    sessionStorage.clear()
    resetMockState()
  })

  it('login dev: correo → challengeId → navegar a /2fa', async () => {
    const user = userEvent.setup()
    renderWithAuth('/login')

    const emailInput = await screen.findByLabelText(/correo \(modo desarrollo\)/i)
    await user.type(emailInput, 'jugador@kp.test')
    await user.click(screen.getByRole('button', { name: /entrar \(dev\)/i }))

    await waitFor(() => {
      expect(sessionStorage.getItem('kp.challengeId')).toBe('c-1')
      expect(sessionStorage.getItem('kp.email')).toBe('jugador@kp.test')
      expect(sessionStorage.getItem('kp.expiresInSec')).toBe('300')
    })
  })

  it('2FA: código correcto inicia sesión y navega al lobby', async () => {
    const user = userEvent.setup()
    sessionStorage.setItem('kp.challengeId', 'c-1')
    sessionStorage.setItem('kp.email', 'jugador@kp.test')
    sessionStorage.setItem('kp.expiresInSec', '300')

    renderWithAuth('/2fa')

    await waitFor(() => {
      expect(screen.getByTestId('two-factor-countdown')).toBeInTheDocument()
    })

    const codeInput = screen.getByLabelText(/código de 6 dígitos/i)
    await user.type(codeInput, '123456')
    await user.click(screen.getByRole('button', { name: /verificar/i }))

    await waitFor(() => {
      expect(screen.getByTestId('player-name')).toHaveTextContent('TestPlayer')
    })
  })

  it('2FA: código incorrecto muestra error 401', async () => {
    const user = userEvent.setup()
    sessionStorage.setItem('kp.challengeId', 'c-1')
    sessionStorage.setItem('kp.email', 'jugador@kp.test')

    renderWithAuth('/2fa')

    await waitFor(() => {
      expect(screen.getByTestId('two-factor-countdown')).toBeInTheDocument()
    })

    const codeInput = screen.getByLabelText(/código de 6 dígitos/i)
    await user.type(codeInput, '000000')
    await user.click(screen.getByRole('button', { name: /verificar/i }))

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/código incorrecto/i)
    })
  })

  it('2FA: sin desafío guardado redirige a /login', async () => {
    renderWithAuth('/2fa')

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /continuar con google/i })).toBeInTheDocument()
    })
  })

  it('RequireAuth: sin sesión redirige a /login', async () => {
    renderWithAuth('/lobby')

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /continuar con google/i })).toBeInTheDocument()
    })
  })

  it('logout: limpia la sesión y vuelve a /login', async () => {
    const user = userEvent.setup()
    sessionStorage.setItem('kp.refreshToken', 'mock-refresh-token')
    sessionStorage.setItem('kp.challengeId', 'c-1')
    sessionStorage.setItem('kp.email', 'jugador@kp.test')

    renderWithAuth('/2fa')

    const codeInput = await screen.findByLabelText(/código de 6 dígitos/i)
    await user.type(codeInput, '123456')
    await user.click(screen.getByRole('button', { name: /verificar/i }))
    await waitFor(() => {
      expect(screen.getByTestId('player-name')).toHaveTextContent('TestPlayer')
    })

    await user.click(screen.getByRole('button', { name: /logout/i }))

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /continuar con google/i })).toBeInTheDocument()
    })
    expect(sessionStorage.getItem('kp.refreshToken')).toBeNull()
  })
})

describe('AuthProvider: refresh sobrevive a recargar la página', () => {
  beforeEach(() => {
    sessionStorage.clear()
    resetMockState()
  })

  it('restaura la sesión con refresh token y carga el perfil', async () => {
    sessionStorage.setItem('kp.refreshToken', 'mock-refresh-token')

    let refreshCalled = 0
    server.use(
      mswHttp.post(`${BASE}/api/v1/auth/refresh`, async () => {
        refreshCalled++
        return HttpResponse.json({
          accessToken: 'new-access-token',
          refreshToken: 'new-refresh-token',
          expiresInSec: 900,
          player: { playerId: 'p-1', displayName: 'TestPlayer', roles: ['PLAYER'] }
        })
      })
    )

    renderWithAuth('/lobby')

    await waitFor(() => {
      expect(refreshCalled).toBe(1)
      expect(screen.getByTestId('player-name')).toHaveTextContent('TestPlayer')
    })
  })

  it('refresh rechazado limpia la sesión y queda no autenticado', async () => {
    sessionStorage.setItem('kp.refreshToken', 'expired-refresh')

    server.use(
      mswHttp.post(`${BASE}/api/v1/auth/refresh`, () => {
        return HttpResponse.json(
          { title: 'Unauthorized', status: 401, detail: 'Refresh token inválido' },
          { status: 401 }
        )
      })
    )

    renderWithAuth('/lobby')

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /continuar con google/i })).toBeInTheDocument()
    })
    expect(sessionStorage.getItem('kp.refreshToken')).toBeNull()
  })

  it('sin refresh token no intenta refresh y queda no autenticado', async () => {
    let refreshCalled = 0
    server.use(
      mswHttp.post(`${BASE}/api/v1/auth/refresh`, async () => {
        refreshCalled++
        return HttpResponse.json({
          accessToken: 'new-access-token',
          refreshToken: 'new-refresh-token',
          expiresInSec: 900,
          player: { playerId: 'p-1', displayName: 'TestPlayer', roles: ['PLAYER'] }
        })
      })
    )

    renderWithAuth('/lobby')

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /continuar con google/i })).toBeInTheDocument()
    })
    expect(refreshCalled).toBe(0)
  })
})
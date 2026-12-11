import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { XpBar, xpForNextLevel, xpProgress } from '../components/XpBar'
import { Pagination } from '../components/Pagination'
import { AppLayout } from '../components/AppLayout'
import { AuthContext, type AuthContextValue } from '../auth/AuthContext'

describe('XpBar', () => {
  it('calcula la XP requerida para el siguiente nivel (100·nivel²)', () => {
    expect(xpForNextLevel(1)).toBe(100)
    expect(xpForNextLevel(2)).toBe(400)
    expect(xpForNextLevel(5)).toBe(2500)
  })

  it('calcula el progreso hacia el siguiente nivel', () => {
    expect(xpProgress(1, 50)).toBe(50)
    expect(xpProgress(2, 200)).toBe(50)
    expect(xpProgress(1, 100)).toBe(0)
  })

  it('renderiza la barra de XP', () => {
    render(<XpBar level={3} xp={500} />)
    expect(screen.getByRole('progressbar')).toBeInTheDocument()
    expect(screen.getByText(/Nivel\s+3/)).toBeInTheDocument()
  })
})

describe('AppLayout', () => {
  const baseAuth: AuthContextValue = {
    player: null,
    isAuthenticated: false,
    isModerator: false,
    signIn: () => {},
    signOut: async () => {},
    restoreSession: async () => false,
    refreshTokens: async () => false
  }

  it('no muestra la barra de navegación si no hay sesión', () => {
    render(
      <AuthContext.Provider value={baseAuth}>
        <MemoryRouter>
          <AppLayout>
            <div>contenido</div>
          </AppLayout>
        </MemoryRouter>
      </AuthContext.Provider>
    )
    expect(screen.queryByLabelText('Navegación principal')).not.toBeInTheDocument()
    expect(screen.getByText('contenido')).toBeInTheDocument()
  })

  it('muestra la navegación y el nombre del jugador si hay sesión', () => {
    render(
      <AuthContext.Provider
        value={{
          ...baseAuth,
          player: { playerId: 'p-1', displayName: 'Kouzou', roles: ['PLAYER'] },
          isAuthenticated: true
        }}
      >
        <MemoryRouter>
          <AppLayout>
            <div>contenido</div>
          </AppLayout>
        </MemoryRouter>
      </AuthContext.Provider>
    )
    expect(screen.getByLabelText('Navegación principal')).toBeInTheDocument()
    expect(screen.getByText('Kouzou')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Lobby' })).toBeInTheDocument()
  })

  it('oculta el enlace de moderación si el jugador no es MODERATOR', () => {
    render(
      <AuthContext.Provider
        value={{
          ...baseAuth,
          player: { playerId: 'p-1', displayName: 'Kouzou', roles: ['PLAYER'] },
          isAuthenticated: true
        }}
      >
        <MemoryRouter>
          <AppLayout>
            <div>contenido</div>
          </AppLayout>
        </MemoryRouter>
      </AuthContext.Provider>
    )
    expect(screen.queryByRole('link', { name: 'Moderación' })).not.toBeInTheDocument()
  })

  it('muestra el enlace de moderación si el jugador es MODERATOR', () => {
    render(
      <AuthContext.Provider
        value={{
          ...baseAuth,
          player: { playerId: 'p-1', displayName: 'Mod', roles: ['PLAYER', 'MODERATOR'] },
          isAuthenticated: true,
          isModerator: true
        }}
      >
        <MemoryRouter>
          <AppLayout>
            <div>contenido</div>
          </AppLayout>
        </MemoryRouter>
      </AuthContext.Provider>
    )
    expect(screen.getByRole('link', { name: 'Moderación' })).toBeInTheDocument()
  })
})

describe('Pagination', () => {
  it('no renderiza si hay una sola página', () => {
    const { container } = render(
      <Pagination page={0} size={20} total={15} onChange={() => {}} />
    )
    expect(container.firstChild).toBeNull()
  })

  it('renderiza controles de paginación', () => {
    render(<Pagination page={1} size={20} total={100} onChange={() => {}} />)
    expect(screen.getByText(/Página 2 de 5/)).toBeInTheDocument()
    expect(screen.getByLabelText('Anterior')).toBeInTheDocument()
    expect(screen.getByLabelText('Siguiente')).toBeInTheDocument()
  })

  it('deshabilita el botón anterior en la primera página', () => {
    render(<Pagination page={0} size={20} total={100} onChange={() => {}} />)
    expect(screen.getByLabelText('Anterior')).toBeDisabled()
  })

  it('deshabilita el botón siguiente en la última página', () => {
    render(<Pagination page={4} size={20} total={100} onChange={() => {}} />)
    expect(screen.getByLabelText('Siguiente')).toBeDisabled()
  })
})
import { describe, expect, it, vi } from 'vitest'
import { http as mswHttp, HttpResponse } from 'msw'
import { createHttp, ApiError } from '../api/http'
import { server } from '../mocks/server'

const BASE = 'http://localhost:8080'

describe('Capa HTTP (http.ts)', () => {
  it('parsea application/problem+json en errores', async () => {
    server.use(
      mswHttp.get(`${BASE}/api/v1/test`, () => {
        return HttpResponse.json(
          {
            type: 'https://killerprotocol.dev/problems/test',
            title: 'Test Error',
            status: 400,
            detail: 'Error de prueba',
            errors: [{ field: 'test', message: 'Campo inválido' }]
          },
          {
            status: 400,
            headers: { 'Content-Type': 'application/problem+json' }
          }
        )
      })
    )

    const httpClient = createHttp({
      baseUrl: BASE,
      getAccessToken: () => null,
      getRefreshToken: () => null,
      onSessionExpired: () => {}
    })

    const error = (await httpClient.request('/api/v1/test').catch((e) => e)) as ApiError

    expect(error).toBeInstanceOf(ApiError)
    expect(error.status).toBe(400)
    expect(error.title).toBe('Test Error')
    expect(error.detail).toBe('Error de prueba')
    expect(error.type).toBe('https://killerprotocol.dev/problems/test')
    expect(error.errors).toEqual([{ field: 'test', message: 'Campo inválido' }])
  })

  it('401 en ruta protegida: intenta refresh y reintenta una vez', async () => {
    let callCount = 0
    let refreshTokenCalls = 0

    server.use(
      mswHttp.get(`${BASE}/api/v1/protected`, () => {
        callCount++
        if (callCount === 1) {
          return HttpResponse.json(
            { title: 'Unauthorized', status: 401, detail: 'Token vencido' },
            { status: 401 }
          )
        }
        return HttpResponse.json({ data: 'success' })
      }),
      mswHttp.post(`${BASE}/api/v1/auth/refresh`, async () => {
        refreshTokenCalls++
        return HttpResponse.json({
          accessToken: 'new-token',
          refreshToken: 'new-refresh',
          expiresInSec: 900,
          player: { playerId: 'p-1', displayName: 'Test', roles: ['PLAYER'] }
        })
      })
    )

    let currentToken: string | null = 'expired-token'
    const httpClient = createHttp({
      baseUrl: BASE,
      getAccessToken: () => currentToken,
      getRefreshToken: () => 'valid-refresh',
      onSessionExpired: () => {}
    })

    const originalRequest = httpClient.request
    httpClient.request = async (path, options) => {
      try {
        return await originalRequest(path, options)
      } catch (error) {
        if ((error as ApiError).status === 401) {
          currentToken = 'new-token'
        }
        throw error
      }
    }

    const result = await httpClient.request<{ data: string }>('/api/v1/protected')

    expect(result).toEqual({ data: 'success' })
    expect(callCount).toBe(2)
    expect(refreshTokenCalls).toBe(1)
  })

  it('refresh compartido: 3 llamadas simultáneas → 1 refresh', async () => {
    let refreshTokenCalls = 0
    let firstCallDone = false

    server.use(
      mswHttp.get(`${BASE}/api/v1/endpoint`, ({ request }) => {
        const auth = request.headers.get('authorization')
        if (auth === 'Bearer expired' || !firstCallDone) {
          firstCallDone = true
          return HttpResponse.json(
            { title: 'Unauthorized', status: 401, detail: 'Token vencido' },
            { status: 401 }
          )
        }
        return HttpResponse.json({ ok: true })
      }),
      mswHttp.post(`${BASE}/api/v1/auth/refresh`, async () => {
        refreshTokenCalls++
        return HttpResponse.json({
          accessToken: 'refreshed-token',
          refreshToken: 'new-refresh',
          expiresInSec: 900,
          player: { playerId: 'p-1', displayName: 'Test', roles: ['PLAYER'] }
        })
      })
    )

    let currentToken: string | null = 'expired'
    const httpClient = createHttp({
      baseUrl: BASE,
      getAccessToken: () => currentToken,
      getRefreshToken: () => 'valid-refresh',
      onSessionExpired: () => {}
    })

    const originalRefresh = httpClient.refresh
    httpClient.refresh = async () => {
      const token = await originalRefresh()
      if (token) currentToken = token
      return token
    }

    const promises = [
      httpClient.request('/api/v1/endpoint'),
      httpClient.request('/api/v1/endpoint'),
      httpClient.request('/api/v1/endpoint')
    ]

    await Promise.all(promises)

    expect(refreshTokenCalls).toBe(1)
  })

  it('error de red: lanza NetworkError con status 0', async () => {
    server.use(
      mswHttp.get(`${BASE}/api/v1/test`, () => {
        return HttpResponse.error()
      })
    )

    const httpClient = createHttp({
      baseUrl: BASE,
      getAccessToken: () => null,
      getRefreshToken: () => null,
      onSessionExpired: () => {}
    })

    const error = (await httpClient.request('/api/v1/test').catch((e) => e)) as ApiError

    expect(error).toBeInstanceOf(ApiError)
    expect(error.status).toBe(0)
  })

  it('403: no cierra la sesión', async () => {
    server.use(
      mswHttp.get(`${BASE}/api/v1/forbidden`, () => {
        return HttpResponse.json(
          { title: 'Forbidden', status: 403, detail: 'Sin permiso' },
          { status: 403 }
        )
      })
    )

    const onSessionExpired = vi.fn()
    const httpClient = createHttp({
      baseUrl: BASE,
      getAccessToken: () => 'valid-token',
      getRefreshToken: () => 'valid-refresh',
      onSessionExpired
    })

    const error = (await httpClient.request('/api/v1/forbidden').catch((e) => e)) as ApiError

    expect(error).toBeInstanceOf(ApiError)
    expect(error.status).toBe(403)
    expect(onSessionExpired).not.toHaveBeenCalled()
  })

  it('204 No Content: devuelve undefined', async () => {
    server.use(
      mswHttp.delete(`${BASE}/api/v1/resource/:id`, () => {
        return new HttpResponse(null, { status: 204 })
      })
    )

    const httpClient = createHttp({
      baseUrl: BASE,
      getAccessToken: () => 'token',
      getRefreshToken: () => 'refresh',
      onSessionExpired: () => {}
    })

    const result = await httpClient.request('/api/v1/resource/123', { method: 'DELETE' })

    expect(result).toBeUndefined()
  })
})
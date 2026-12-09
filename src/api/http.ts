import type { ProblemDetails, RefreshRequest } from './types'

export interface ApiErrorInit {
  status: number
  title: string
  detail: string
  type: string
  errors?: ProblemDetails['errors']
}

export class ApiError extends Error implements ApiErrorInit {
  readonly status: number
  readonly title: string
  readonly detail: string
  readonly type: string
  readonly errors?: ProblemDetails['errors']

  constructor(init: ApiErrorInit) {
    super(init.detail || init.title || `Error ${init.status}`)
    this.name = 'ApiError'
    this.status = init.status
    this.title = init.title
    this.detail = init.detail
    this.type = init.type
    this.errors = init.errors
  }
}

export class NetworkError extends ApiError {
  constructor() {
    super({
      status: 0,
      title: 'network',
      detail: 'No se pudo conectar con el servidor. Comprueba la URL y vuelve a intentar.',
      type: 'about:network'
    })
    this.name = 'NetworkError'
  }
}

export interface RequestOptions {
  method?: string
  body?: unknown
  headers?: Record<string, string>
  auth?: boolean
}

export interface HttpConfig {
  baseUrl: string
  getAccessToken: () => string | null
  getRefreshToken: () => string | null
  onSessionExpired: () => void
  refreshUrl?: string
  fetchImpl?: typeof fetch
}

const DEFAULT_BASE = 'http://localhost:8080'
const API_PREFIX = '/api/v1'

function normalizeBase(url: string): string {
  return (url || DEFAULT_BASE).replace(/\/+$/, '')
}

export function createHttp(config: HttpConfig) {
  const base = normalizeBase(config.baseUrl)
  const refreshPath = config.refreshUrl ?? `${API_PREFIX}/auth/refresh`
  const doFetch = config.fetchImpl ?? ((...args: Parameters<typeof fetch>) => fetch(...args))

  let accessToken: string | null = null
  let refreshPromise: Promise<string | null> | null = null

  const tokens = {
    getAccessToken: () => accessToken,
    setAccessToken: (t: string | null) => {
      accessToken = t
    },
    getRefreshToken: () => config.getRefreshToken(),
    clear() {
      accessToken = null
      config.onSessionExpired()
    }
  }

  async function refresh(): Promise<string | null> {
    if (refreshPromise) return refreshPromise

    refreshPromise = (async () => {
      const refreshToken = tokens.getRefreshToken()
      if (!refreshToken) return null
      try {
        const response = await doFetch(`${base}${refreshPath}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ refreshToken } satisfies RefreshRequest)
        })
        if (!response.ok) return null
        const data = (await response.json()) as { accessToken?: string }
        if (!data.accessToken) return null
        accessToken = data.accessToken
        return data.accessToken
      } catch {
        return null
      } finally {
        refreshPromise = null
      }
    })()

    return refreshPromise
  }

  async function parseError(response: Response): Promise<ApiError> {
    let problem: Partial<ProblemDetails> = {}
    try {
      const contentType = response.headers.get('content-type') ?? ''
      if (contentType.includes('application/problem+json')) {
        problem = (await response.json()) as Partial<ProblemDetails>
      } else {
        const text = await response.text()
        if (text) {
          try {
            problem = JSON.parse(text) as Partial<ProblemDetails>
          } catch {
          }
        }
      }
    } catch {
    }

    return new ApiError({
      status: response.status,
      title: problem.title ?? `Error ${response.status}`,
      detail: problem.detail ?? `La solicitud falló (${response.status}).`,
      type: problem.type ?? 'about:blank',
      errors: problem.errors
    })
  }

  async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
    const { method = 'GET', body, headers = {}, auth = true } = options
    const send = async (token: string | null): Promise<Response> => {
      const finalHeaders: Record<string, string> = {
        'Content-Type': 'application/json',
        ...headers
      }
      if (auth && token) finalHeaders.Authorization = `Bearer ${token}`
      return doFetch(`${base}${path}`, {
        method,
        headers: finalHeaders,
        body: body !== undefined ? JSON.stringify(body) : undefined
      })
    }

    let response: Response
    try {
      response = await send(auth ? tokens.getAccessToken() : null)
    } catch {
      throw new NetworkError()
    }

    if (response.status === 204) return undefined as T

    if (response.status === 401 && auth) {
      const newToken = await refresh()
      if (!newToken) {
        tokens.clear()
        throw await parseError(response)
      }
      try {
        response = await send(newToken)
      } catch {
        throw new NetworkError()
      }
      if (response.status === 401) {
        tokens.clear()
        throw await parseError(response)
      }
    }

    if (!response.ok) {
      throw await parseError(response)
    }

    return (await response.json()) as T
  }

  return {
    base,
    tokens,
    request,
    refresh
  }
}

export type HttpClient = ReturnType<typeof createHttp>
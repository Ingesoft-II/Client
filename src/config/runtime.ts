/**
 * Configuración del cliente en TIEMPO DE EJECUCIÓN.
 */

export interface AppConfig {
  apiUrl: string
  googleClientId: string
  devLogin: boolean
}

const RUNTIME_GLOBAL = '__APP_CONFIG__'

export const DEFAULT_API_URL = 'http://localhost:8080'

interface RuntimeConfigShape {
  apiUrl?: string
  googleClientId?: string
  devLogin?: string | boolean
}

function readRuntimeGlobal(): RuntimeConfigShape {
  if (typeof window === 'undefined') return {}
  const value = (window as unknown as Record<string, unknown>)[RUNTIME_GLOBAL]
  return (value ?? {}) as RuntimeConfigShape
}

function firstNonEmpty(...values: Array<string | undefined>): string {
  for (const value of values) {
    if (typeof value === 'string' && value.trim() !== '') return value.trim()
  }
  return ''
}

function toBoolean(value: string | boolean | undefined): boolean {
  if (typeof value === 'boolean') return value
  if (typeof value !== 'string') return false
  return value.trim().toLowerCase() === 'true'
}

function stripTrailingSlash(url: string): string {
  return url.replace(/\/+$/, '')
}

export function resolveAppConfig(): AppConfig {
  const runtime = readRuntimeGlobal()

  const apiUrl = firstNonEmpty(runtime.apiUrl, import.meta.env.VITE_API_URL) || DEFAULT_API_URL
  const googleClientId = firstNonEmpty(runtime.googleClientId, import.meta.env.VITE_GOOGLE_CLIENT_ID)

  const rawDevLogin = runtime.devLogin ?? import.meta.env.VITE_DEV_LOGIN
  const devLogin = rawDevLogin === undefined ? false : toBoolean(rawDevLogin)

  return { apiUrl: stripTrailingSlash(apiUrl), googleClientId, devLogin }
}

export function getApiUrl(): string {
  return resolveAppConfig().apiUrl
}

export function isDevLoginEnabled(): boolean {
  return resolveAppConfig().devLogin
}

export function getGoogleClientId(): string {
  return resolveAppConfig().googleClientId
}
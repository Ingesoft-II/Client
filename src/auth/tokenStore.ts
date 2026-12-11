const REFRESH_KEY = 'kp.refreshToken'

export interface TokenStore {
  getAccessToken: () => string | null
  setAccessToken: (token: string | null) => void
  getRefreshToken: () => string | null
  setRefreshToken: (token: string | null) => void
  clear: () => void
}

export function createTokenStore(): TokenStore {
  let accessToken: string | null = null

  return {
    getAccessToken: () => accessToken,
    setAccessToken: (token) => {
      accessToken = token
    },
    getRefreshToken: () => {
      try {
        return sessionStorage.getItem(REFRESH_KEY)
      } catch {
        return null
      }
    },
    setRefreshToken: (token) => {
      try {
        if (token === null) sessionStorage.removeItem(REFRESH_KEY)
        else sessionStorage.setItem(REFRESH_KEY, token)
      } catch {
      }
    },
    clear: () => {
      accessToken = null
      try {
        sessionStorage.removeItem(REFRESH_KEY)
      } catch {
      }
    }
  }
}
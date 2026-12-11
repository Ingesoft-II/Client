/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_URL: string
  readonly VITE_GOOGLE_CLIENT_ID: string
  readonly VITE_DEV_LOGIN: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}

interface RuntimeAppConfig {
  apiUrl?: string
  googleClientId?: string
  devLogin?: string
}

interface Window {
  __APP_CONFIG__?: RuntimeAppConfig
}
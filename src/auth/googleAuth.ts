export interface GoogleCredentialResponse {
  credential: string
  select_by?: string
}

interface GoogleIdNamespace {
  accounts: {
    id: {
      initialize: (config: {
        client_id: string
        callback: (response: GoogleCredentialResponse) => void
        auto_select?: boolean
        cancel_on_tap_outside?: boolean
      }) => void
      renderButton: (
        parent: HTMLElement,
        options: {
          theme?: 'outline' | 'filled_blue' | 'filled_black'
          size?: 'large' | 'medium' | 'small'
          text?: 'continue_with' | 'signin_with' | 'signup_with'
          shape?: 'rectangular' | 'pill' | 'circle' | 'square'
          width?: number
          locale?: string
        }
      ) => void
      prompt: (
        listener?: (notification: {
          isNotDisplayed: () => boolean
          isSkippedMoment: () => boolean
          getNotDisplayedReason: () => string
          isImmediateProcessingFailed?: () => boolean
          getErrorType?: () => string
        }) => void
      ) => void
      cancel: () => void
      disableAutoSelect: () => void
    }
  }
}

declare global {
  interface Window {
    google?: GoogleIdNamespace
  }
}

const GIS_URL = 'https://accounts.google.com/gsi/client'
let scriptPromise: Promise<GoogleIdNamespace> | null = null

export function loadGoogleScript(): Promise<GoogleIdNamespace> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Google Identity Services requiere un entorno de navegador.'))
  }
  if (window.google?.accounts?.id) return Promise.resolve(window.google)
  if (scriptPromise) return scriptPromise

  scriptPromise = new Promise<GoogleIdNamespace>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${GIS_URL}"]`
    )
    const script = existing ?? document.createElement('script')

    const onLoad = () => {
      if (window.google?.accounts?.id) resolve(window.google)
      else reject(new Error('Google Identity Services no se inicializó correctamente.'))
    }
    const onError = () => {
      scriptPromise = null
      reject(new Error('No se pudo cargar Google Identity Services.'))
    }

    script.addEventListener('load', onLoad)
    script.addEventListener('error', onError)

    if (!existing) {
      script.src = GIS_URL
      script.async = true
      script.defer = true
      document.head.appendChild(script)
    } else if (window.google?.accounts?.id) {
      onLoad()
    }
  })

  return scriptPromise
}

export interface OneTapOptions {
  clientId: string
  onCredential: (credential: string) => void
  onError?: (message: string) => void
}

export async function renderGoogleButton(
  parent: HTMLElement,
  options: OneTapOptions
): Promise<() => void> {
  const google = await loadGoogleScript()

  google.accounts.id.initialize({
    client_id: options.clientId,
    callback: (response) => {
      if (response?.credential) options.onCredential(response.credential)
    },
    cancel_on_tap_outside: true
  })

  google.accounts.id.renderButton(parent, {
    theme: 'filled_blue',
    size: 'large',
    text: 'continue_with',
    shape: 'pill',
    width: 320,
    locale: 'es'
  })

  try {
    google.accounts.id.prompt((notification) => {
      if (!notification) return

      if (notification.isNotDisplayed?.()) {
        console.warn('[google] prompt no mostrado:', notification.getNotDisplayedReason?.() ?? 'unknown')
      }
    })
  } catch {
  }

  return () => {
    try {
      google.accounts.id.cancel()
    } catch {
    }
  }
}
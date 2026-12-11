# Autenticación y Autorización — Killer Protocol (Cliente Web)

---

## 1. Resumen

El flujo completo de autenticación del cliente en una frase: **Google Identity
Services (o el modo desarrollo por correo) → challenge 2FA por código de 6 dígitos →
verificación → emisión de tokens (`accessToken` + `refreshToken`) → sesión restaurable
tras recargar y expirable de forma segura**.

El cliente es una SPA React 18 que:

- Inicia sesión con Google ([`src/auth/googleAuth.ts`](src/auth/googleAuth.ts:47)) o,
  si `VITE_DEV_LOGIN` está activo, con un formulario de correo de desarrollo
  ([`src/pages/Login.tsx:39`](src/pages/Login.tsx:39)).
- Recibe un challenge 2FA y verifica un código de 6 dígitos en `/2fa`
  ([`src/pages/TwoFactor.tsx:57`](src/pages/TwoFactor.tsx:57)).
- Guarda el **access token solo en memoria** y el **refresh token en
  `sessionStorage`** ([`src/auth/tokenStore.ts:1`](src/auth/tokenStore.ts:1)).
- Restaura la sesión al arrancar mediante refresh + perfil
  ([`src/auth/AuthProvider.tsx:73`](src/auth/AuthProvider.tsx:73)).
- Aplica guardas de ruta (`RequireAuth`, `RequireRole`) y distingue el rol
  `MODERATOR` ([`src/api/types.ts:45`](src/api/types.ts:45)).

## 2. Proveedores y modos de login

### 2.1 Google Identity Services (GIS)

- El script de GIS se carga **de forma lazy** desde
  `https://accounts.google.com/gsi/client` (`GIS_URL`,
  [`src/auth/googleAuth.ts:47`](src/auth/googleAuth.ts:47)) mediante
  `loadGoogleScript` ([`src/auth/googleAuth.ts:50`](src/auth/googleAuth.ts:50)), que
  evita cargar el script si `window.google.accounts.id` ya existe y **deduplica** la
  carga con una promesa compartida (`scriptPromise`, línea 48).
- `renderGoogleButton` ([`src/auth/googleAuth.ts:94`](src/auth/googleAuth.ts:94))
  inicializa GIS (`google.accounts.id.initialize`, línea 100), renderiza el botón
  (`renderButton`, línea 108, con `locale: 'es'`, tema `filled_blue` y forma `pill`)
  y muestra el prompt de One Tap (línea 118). La inicialización usa
  **`cancel_on_tap_outside: true`** (línea 105).
- La página [`src/pages/Login.tsx:48-66`](src/pages/Login.tsx:48) renderiza el botón
  en el nodo `data-testid="google-button"` cuando hay `clientId` configurado; si no lo
  hay, muestra un botón deshabilitado y el aviso
  `es.login.googleNotConfigured` ("Google Client ID no configurado…",
  [`src/i18n/es.ts:37`](src/i18n/es.ts:37)).
- El **client ID** se resuelve en runtime con `getGoogleClientId()`
  ([`src/config/runtime.ts:64`](src/config/runtime.ts:64)), que sigue la cascada
  `window.__APP_CONFIG__` → `import.meta.env.VITE_GOOGLE_CLIENT_ID`
  ([`src/config/runtime.ts:48`](src/config/runtime.ts:48)).
- Cuando GIS devuelve la credencial, `Login.tsx` llama a `startChallenge(credential)`
  (línea 55) con el `idToken` de Google.

### 2.2 Modo desarrollo (`VITE_DEV_LOGIN`)

- Si `isDevLoginEnabled()` ([`src/config/runtime.ts:60`](src/config/runtime.ts:60),
  derivado de `VITE_DEV_LOGIN` en la cascada de
  [`src/config/runtime.ts:50-51`](src/config/runtime.ts:50)) es verdadero,
  [`src/pages/Login.tsx:86-103`](src/pages/Login.tsx:86) muestra un formulario por
  correo (`handleDevLogin`, línea 39).
- El login de desarrollo envía `idToken` con formato `dev:<correo>`
  (`startChallenge(\`dev:${devEmail.trim()}\`, devEmail.trim())`, línea 42). En las
  pruebas, `VITE_DEV_LOGIN=true` está fijado en [`vite.config.ts:16`](vite.config.ts:16).
- El mismo modo habilita los tokens de pago de prueba en la tienda
  (`tok_ok`, `tok_declined`, `tok_timeout`,
  [`src/components/PurchaseDialog.tsx:7`](src/components/PurchaseDialog.tsx:7)).

> **Nota**: el modo de desarrollo y los tokens de prueba son mecanismos auxiliares de
> integración/pruebas; no representan el flujo real de producción (que pasa por GIS y
> 2FA por correo).

## 3. Endpoints de autenticación

El detalle completo está en [`docs/02-API-CONTRATO.md`](docs/02-API-CONTRATO.md)
(sección 4.1). Resumen:

| Método | Ruta | Autenticación | Cuerpo | Respuesta | Errores mapeados en el cliente |
|---|---|---|---|---|---|
| POST | `/api/v1/auth/google` | No | `GoogleAuthRequest` | `GoogleAuthResponse` | — |
| POST | `/api/v1/auth/2fa/verify` | No | `TwoFactorVerifyRequest` | `AuthResponse` | 401, 429 ([`src/pages/TwoFactor.tsx:79-85`](src/pages/TwoFactor.tsx:79)) |
| POST | `/api/v1/auth/refresh` | No | `RefreshRequest` | `AuthResponse` | — |
| POST | `/api/v1/auth/logout` | Sí | `LogoutRequest` | `void` (204) | — |

Tipos relevantes ([`src/api/types.ts`](src/api/types.ts)):

- `GoogleAuthRequest` (línea 16): `{ idToken: string }`.
- `GoogleAuthResponse` (línea 20): `{ challengeId, channel: 'EMAIL', expiresInSec }`.
- `TwoFactorVerifyRequest` (línea 26): `{ challengeId, code }`.
- `AuthResponse` (línea 51): `{ accessToken, refreshToken, expiresInSec, player: PlayerInfo }`.
- `PlayerInfo` (línea 39): `{ playerId, displayName, roles: PlayerRole[] }`.
- `PlayerRole` (línea 45): `'PLAYER' | 'MODERATOR'`.

Todos los métodos de autenticación se implementan en
[`src/api/auth.ts:13-45`](src/api/auth.ts:13) con `auth: false`, excepto `logout`
(línea 39), que se envía autenticado.

## 4. Flujo de login

```mermaid
sequenceDiagram
    autonumber
    actor U as Usuario
    participant L as Login.tsx
    participant G as Google Identity Services
    participant API as API (backend)
    participant SS as sessionStorage
    participant T as TwoFactor.tsx
    participant P as AuthProvider (signIn)

    U->>L: Abre /login
    alt Modo desarrollo (VITE_DEV_LOGIN)
        U->>L: Escribe correo y envía
        L->>API: POST /api/v1/auth/google { idToken: "dev:<correo>" }
    else Google Identity Services
        L->>G: renderGoogleButton(clientId, callback)
        G-->>L: credential (idToken)
        L->>API: POST /api/v1/auth/google { idToken }
    end
    Note over L: startChallenge (src/pages/Login.tsx:20-37)
    API-->>L: GoogleAuthResponse { challengeId, channel: 'EMAIL', expiresInSec }
    L->>SS: setItem kp.challengeId, kp.expiresInSec, kp.email
    L->>T: navigate('/2fa')
    Note over T: restaura challenge (src/pages/TwoFactor.tsx:28-39)<br/>y arranca countdown de expiración (41-55)
    U->>T: Introduce código de 6 dígitos
    Note over T: handleVerify exige 6 dígitos (src/pages/TwoFactor.tsx:59)<br/>input pattern [0-9]{6}, maxLength 6 (133-143)
    T->>API: POST /api/v1/auth/2fa/verify { challengeId, code }
    alt Código correcto
        API-->>T: AuthResponse { accessToken, refreshToken, expiresInSec, player }
        T->>P: signIn({ accessToken, refreshToken, player }) (68-72)
        P->>P: http.tokens.setAccessToken + tokenStore.setRefreshToken + setPlayer
        T->>SS: removeItem kp.challengeId, kp.expiresInSec, kp.email (73-75)
        T->>T: navigate('/lobby', { replace: true }) (76)
    else 401 (código inválido)
        API-->>T: 401
        T->>U: errorInvalid "Código incorrecto" (79-80)
    else 429 (demasiados intentos)
        API-->>T: 429
        T->>U: errorTooMany "Demasiados intentos" (81-82)
    end
```

### 4.1 Página de login (`src/pages/Login.tsx`)

- `startChallenge` ([`src/pages/Login.tsx:20-37`](src/pages/Login.tsx:20)): llama a
  `authApi.google({ idToken })`, guarda el challenge en `sessionStorage`
  (`kp.challengeId`, `kp.expiresInSec`, y `kp.email` si hay correo, líneas 26-28) y
  navega a `/2fa` (línea 29).
- Renderizado del botón Google con `renderGoogleButton` (líneas 48-66) y fallback sin
  `clientId` (líneas 73-84).
- Login de desarrollo (líneas 39-43, 86-103) descrito en la sección 2.2.

### 4.2 Página de 2FA (`src/pages/TwoFactor.tsx`)

- **Restauración del challenge** ([`src/pages/TwoFactor.tsx:28-39`](src/pages/TwoFactor.tsx:28)):
  lee `kp.challengeId`, `kp.email` y `kp.expiresInSec` de `sessionStorage` (valor por
  defecto 300 s, línea 36); si no hay challenge, redirige a `/login` (línea 33).
- **Countdown de expiración** (líneas 41-55): `setInterval` de 1 s que decrementa
  `secondsLeft`; cuando llega a 0 muestra `es.twoFactor.expired` ("El código caducó…",
  [`src/i18n/es.ts:52`](src/i18n/es.ts:52)) y deshabilita el formulario (líneas 124-128,
  141).
- **Verificación** `handleVerify` ([`src/pages/TwoFactor.tsx:57-89`](src/pages/TwoFactor.tsx:57)):
  exige código de exactamente 6 dígitos (línea 59); el input filtra no dígitos y usa
  `pattern="[0-9]{6}"`, `maxLength={6}` y `autoComplete="one-time-code"` (líneas
  133-143). Al éxito, `signIn` con los tokens (líneas 68-72), limpieza de las claves
  de challenge (líneas 73-75) y navegación a `/lobby` (línea 76).
- **Errores mapeados** ([`src/pages/TwoFactor.tsx:77-85`](src/pages/TwoFactor.tsx:77)):
  **401** → `es.twoFactor.errorInvalid` ("Código incorrecto. Inténtalo de nuevo.",
  [`src/i18n/es.ts:53`](src/i18n/es.ts:53)); **429** → `es.twoFactor.errorTooMany`
  ("Demasiados intentos. Espera antes de reintentar.",
  [`src/i18n/es.ts:54`](src/i18n/es.ts:54)).
- **Reenvío** `handleResend` ([`src/pages/TwoFactor.tsx:91-108`](src/pages/TwoFactor.tsx:91)):
  vuelve a llamar a `authApi.google` con `dev:<correo>` (línea 96, solo con el modo
  dev disponible en el challenge), actualiza el challenge en estado y en
  `sessionStorage` (líneas 100-102) y reinicia el contador.

## 5. Gestión de tokens y almacenamiento

### 5.1 Dónde vive cada token

| Token | Almacenamiento | Código | Persistencia |
|---|---|---|---|
| `accessToken` | **Solo en memoria** (variable de closure en `tokenStore` y en el `tokens` del cliente HTTP) | [`src/auth/tokenStore.ts:12-18`](src/auth/tokenStore.ts:12), [`src/api/http.ts:68-79`](src/api/http.ts:68) | **No** persiste entre recargas |
| `refreshToken` | `sessionStorage`, clave **`kp.refreshToken`** | [`src/auth/tokenStore.ts:1`](src/auth/tokenStore.ts:1), lectura/escritura en [`src/auth/tokenStore.ts:19-31`](src/auth/tokenStore.ts:19) | Persiste mientras viva la pestaña/pestaña de sesión |

`createTokenStore` ([`src/auth/tokenStore.ts:11`](src/auth/tokenStore.ts:11)) encapsula
ambos: `getAccessToken`/`setAccessToken` operan sobre la variable local `accessToken`
(líneas 12, 15-18); `getRefreshToken`/`setRefreshToken` leen y escriben
`sessionStorage['kp.refreshToken']` con `try/catch` (líneas 19-31); `clear()` vacía
ambos (líneas 33-39). El cliente HTTP mantiene su **propia** copia del access token
(`tokens`, [`src/api/http.ts:71-79`](src/api/http.ts:71)) que `signIn` sincroniza
([`src/auth/AuthProvider.tsx:34`](src/auth/AuthProvider.tsx:34)).

### 5.2 Claves de `sessionStorage` y ciclo de vida

| Clave | Escrita en | Lectura en | Limpieza |
|---|---|---|---|
| `kp.refreshToken` | `signIn` ([`src/auth/AuthProvider.tsx:35`](src/auth/AuthProvider.tsx:35)) y `refreshTokens` (línea 61) | `restoreSession` (línea 74), `signOut` (línea 42), `createHttp` vía `getRefreshToken` ([`src/App.tsx:31`](src/App.tsx:31)) | `signOut` y `refreshTokens` fallido (`tokenStore.clear`, [`src/auth/AuthProvider.tsx:50, 66`](src/auth/AuthProvider.tsx:50)); `onSessionExpired` de `createHttp` ([`src/App.tsx:32-34`](src/App.tsx:32)) |
| `kp.challengeId` | `startChallenge` ([`src/pages/Login.tsx:26`](src/pages/Login.tsx:26)) | `TwoFactor` al restaurar (línea 29) | Al verificar 2FA con éxito ([`src/pages/TwoFactor.tsx:73`](src/pages/TwoFactor.tsx:73)) |
| `kp.expiresInSec` | `startChallenge` ([`src/pages/Login.tsx:27`](src/pages/Login.tsx:27)) | `TwoFactor` (línea 31) | Al verificar 2FA con éxito ([`src/pages/TwoFactor.tsx:74`](src/pages/TwoFactor.tsx:74)) |
| `kp.email` | `startChallenge` si hay correo ([`src/pages/Login.tsx:28`](src/pages/Login.tsx:28)) | `TwoFactor` (línea 30) | Al verificar 2FA con éxito ([`src/pages/TwoFactor.tsx:75`](src/pages/TwoFactor.tsx:75)) |

### 5.3 Justificación del diseño

- El **access token no persiste entre recargas**: reduce la superficie de exposición
  de la credencial de acceso; al recargar, la sesión se reconstruye con el refresh
  token (sección 7).
- El **refresh token en `sessionStorage`** (no en `localStorage`) limita su alcance a
  la pestaña/ventana de sesión actual.

## 6. Renovación automática (refresh en 401)

### 6.1 En la capa HTTP

[`src/api/http.ts`](src/api/http.ts) centraliza la renovación:

- El `request` agrega `Authorization: Bearer <accessToken>` cuando la petición es
  autenticada ([`src/api/http.ts:142`](src/api/http.ts:142)).
- Si una petición autenticada recibe **401** ([`src/api/http.ts:159`](src/api/http.ts:159)):
  1. Llama a `refresh()` — deduplicado con `refreshPromise`
     ([`src/api/http.ts:69`](src/api/http.ts:69), [`src/api/http.ts:81-106`](src/api/http.ts:81)):
     varias peticiones concurrentes en 401 comparten una única llamada a
     `POST /api/v1/auth/refresh` con `{ refreshToken }`
     ([`src/api/http.ts:88-92`](src/api/http.ts:88)).
  2. Si el refresh **falla** (sin refresh token, error o respuesta no OK): limpia el
     access token (`tokens.clear`), invoca `onSessionExpired` y lanza el `ApiError`
     original ([`src/api/http.ts:161-165`](src/api/http.ts:161)).
  3. Si el refresh **tiene éxito**, reintenta la petición original una vez con el
     nuevo token ([`src/api/http.ts:166-167`](src/api/http.ts:166)).
  4. Si el reintento vuelve a dar **401**, limpia tokens, invoca `onSessionExpired` y
     lanza el error ([`src/api/http.ts:171-175`](src/api/http.ts:171)).
- `onSessionExpired` se define en la composición de la app y limpia el token store
  completo ([`src/App.tsx:32-34`](src/App.tsx:32)).

### 6.2 En la capa de UI (AuthProvider)

`AuthProvider` complementa lo anterior con su propio ciclo:

- `refreshTokens` ([`src/auth/AuthProvider.tsx:55-71`](src/auth/AuthProvider.tsx:55)):
  renueva ambos tokens con `authApi.refresh`; si falla, limpia tokens y navega a
  `/login`.
- El valor del contexto expone `refreshTokens` para que la UI lo invoque si lo
  necesita.

### 6.3 Diagrama de tokens y sesión

```mermaid
graph TD
    subgraph MEM["Memoria (no persiste)"]
        AT["accessToken<br/>tokenStore.accessToken (src/auth/tokenStore.ts:12)<br/>http.tokens (src/api/http.ts:68)"]
    end

    subgraph SS["sessionStorage (sobrevive recargas de la pestaña)"]
        RT["kp.refreshToken<br/>(src/auth/tokenStore.ts:1)"]
        CH["kp.challengeId / kp.expiresInSec / kp.email<br/>(src/pages/Login.tsx:26-28)"]
    end

    SIGNIN["signIn<br/>(src/auth/AuthProvider.tsx:32-39)"]
    RESTORE["restoreSession<br/>(src/auth/AuthProvider.tsx:73-95)"]
    REFRESH401["refresh en 401<br/>(src/api/http.ts:159-176)"]
    EXPIRED["onSessionExpired → tokens.clear<br/>(src/App.tsx:32-34)"]
    LOGOUT["signOut<br/>(src/auth/AuthProvider.tsx:41-53)"]

    SIGNIN -->|"setAccessToken"| AT
    SIGNIN -->|"setRefreshToken"| RT
    RESTORE -->|"lee refreshToken"| RT
    RESTORE -->|"authApi.refresh → setAccessToken / setRefreshToken"| AT
    REFRESH401 -->|"refresh() con refreshToken"| RT
    REFRESH401 -->|"éxito: nuevo accessToken"| AT
    REFRESH401 -->|"fallo: clear + onSessionExpired"| EXPIRED
    EXPIRED -->|"accessToken = null"| AT
    EXPIRED -->|"kp.refreshToken eliminado"| RT
    LOGOUT -->|"authApi.logout (best-effort)"| RT
    LOGOUT -->|"clear()"| AT
    LOGOUT -->|"clear()"| RT
```

## 7. Restauración de sesión al arrancar

`restoreSession` ([`src/auth/AuthProvider.tsx:73-95`](src/auth/AuthProvider.tsx:73))
se ejecuta al montar el `AuthProvider` (efecto en líneas 93-95):

1. Lee `kp.refreshToken` de `sessionStorage`; si no existe, termina la inicialización
   sin sesión (líneas 74-78).
2. Llama a `refreshTokens()` para obtener un nuevo `accessToken` y rotar el
   `refreshToken` (línea 79).
3. Si el refresh falla, queda sin sesión y se navega a `/login` (líneas 80-83, 64-69).
4. Con el refresh exitoso, carga el perfil con `accountsApi.me()` y reconstruye el
   jugador `{ playerId, displayName, roles }` (líneas 84-87).
5. Mientras `initializing` es verdadero, el proveedor muestra una pantalla de carga
   (`data-testid="auth-loading"`, [`src/auth/AuthProvider.tsx:110-112`](src/auth/AuthProvider.tsx:110)).

El resultado se expone por contexto: `isAuthenticated = !initializing && player !==
null` ([`src/auth/AuthProvider.tsx:100`](src/auth/AuthProvider.tsx:100)).

## 8. Roles y autorización

### 8.1 Rol y estado de autorización

- `PlayerRole` es `'PLAYER' | 'MODERATOR'` ([`src/api/types.ts:45`](src/api/types.ts:45)).
- `isModerator` se deriva de `player.roles.includes('MODERATOR')`
  ([`src/auth/AuthProvider.tsx:101`](src/auth/AuthProvider.tsx:101)) y se expone en
  `AuthContextValue` ([`src/auth/AuthContext.ts:7`](src/auth/AuthContext.ts:7)).
- `useAuth` ([`src/auth/useAuth.ts:5`](src/auth/useAuth.ts:5)) lanza un error si se usa
  fuera de `<AuthProvider>` (línea 8), protegiendo el acceso al contexto.

### 8.2 Guardas de ruta

| Guarda | Comportamiento | Código |
|---|---|---|
| `RequireAuth` | Si `!isAuthenticated` redirige a `/login` preservando la ubicación original en `state.from` | [`src/auth/RequireAuth.tsx:8-10`](src/auth/RequireAuth.tsx:8) |
| `RequireRole` | Si `role === 'MODERATOR'` y `!isModerator` redirige a `/lobby` | [`src/auth/RequireRole.tsx:14-15`](src/auth/RequireRole.tsx:14) |

### 8.3 Tabla de rutas de autenticación

Fuente: [`src/routes.tsx`](src/routes.tsx).

| Ruta | Tipo | Guarda |
|---|---|---|
| `/login` | Pública | — ([`src/routes.tsx:44`](src/routes.tsx:44)) |
| `/2fa` | Pública | — ([`src/routes.tsx:45`](src/routes.tsx:45)) |
| `/lobby` | Protegida | `RequireAuth` ([`src/routes.tsx:48-55`](src/routes.tsx:48)) |
| `/profile` | Protegida | `RequireAuth` ([`src/routes.tsx:56-63`](src/routes.tsx:56)) |
| `/matches` | Protegida | `RequireAuth` ([`src/routes.tsx:64-71`](src/routes.tsx:64)) |
| `/matches/:partidaId` | Protegida | `RequireAuth` ([`src/routes.tsx:72-83`](src/routes.tsx:72)) |
| `/shop` | Protegida | `RequireAuth` ([`src/routes.tsx:84-91`](src/routes.tsx:84)) |
| `/inventory` | Protegida | `RequireAuth` ([`src/routes.tsx:92-99`](src/routes.tsx:92)) |
| `/moderation` | **Moderador** | `RequireAuth` + `RequireRole role="MODERATOR"` ([`src/routes.tsx:102-111`](src/routes.tsx:102)) |
| `/moderation/reports/:reportId` | **Moderador** | `RequireAuth` + `RequireRole role="MODERATOR"` ([`src/routes.tsx:112-121`](src/routes.tsx:112)) |
| `/403` | Pública | — ([`src/routes.tsx:125`](src/routes.tsx:125)) |

## 9. Cierre de sesión

`signOut` ([`src/auth/AuthProvider.tsx:41-53`](src/auth/AuthProvider.tsx:41)):

1. Si hay `refreshToken` en `sessionStorage`, llama a `authApi.logout({ refreshToken })`
   **best-effort** (el error se ignora, líneas 43-48).
2. Limpia el access token del cliente HTTP y el token store (`tokenStore.clear`,
   líneas 49-50).
3. Elimina el jugador del estado y navega a `/login` con `replace` (líneas 51-52).

El botón de logout está en [`src/components/AppLayout.tsx:43`](src/components/AppLayout.tsx:43).
Además, la expiración involuntaria (refresh fallido en 401) provoca la misma limpieza
mediante `onSessionExpired` ([`src/App.tsx:32-34`](src/App.tsx:32)).

## 10. Elementos de prueba (mocks MSW) — explícitamente separados

Los siguientes elementos **son artefactos de pruebas** definidos en los handlers MSW
([`src/mocks/handlers.ts`](src/mocks/handlers.ts)) y **NO representan el
comportamiento del backend real**:

- **Código de verificación `123456`**: el handler de `POST /api/v1/auth/2fa/verify`
  solo acepta el código `'123456'`; cualquier otro devuelve 401
  ([`src/mocks/handlers.ts:257-268`](src/mocks/handlers.ts:257)). En producción el
  código lo genera y valida el backend.
- **Challenge de prueba `c-1`**: el handler de `POST /api/v1/auth/google` devuelve
  `{ challengeId: 'c-1', channel: 'EMAIL', expiresInSec: 300 }`
  ([`src/mocks/handlers.ts:249-253`](src/mocks/handlers.ts:249)).
- **Token de moderador de prueba `mock-moderator-token`**
  ([`src/mocks/handlers.ts:96`](src/mocks/handlers.ts:96)) y el helper
  `setMockModeratorToken` ([`src/mocks/handlers.ts:216-218`](src/mocks/handlers.ts:216)):
  las rutas de moderación del mock solo aceptan `Bearer mock-moderator-token`
  (`isMockModeratorRequest`, [`src/mocks/handlers.ts:220-222`](src/mocks/handlers.ts:220)).
- **Tokens de sesión de prueba**: el mock devuelve `accessToken: 'mock-access-token'`,
  `refreshToken: 'mock-refresh-token'` y en refresh `new-mock-*`
  ([`src/mocks/handlers.ts:270-278, 296-305`](src/mocks/handlers.ts:270)).

Estos valores están aislados en `src/mocks/` y solo se activan en el entorno de
pruebas (Vitest con `server.listen`, [`src/tests/setup.ts:6`](src/tests/setup.ts:6));
el build de producción no los incluye.

## 11. Consideraciones de seguridad

Controles **verificables en el código** (sin inventar mecanismos inexistentes):

- **Access token no persistente**: vive solo en memoria
  ([`src/auth/tokenStore.ts:12`](src/auth/tokenStore.ts:12),
  [`src/api/http.ts:68`](src/api/http.ts:68)); no se escribe en `localStorage` ni en
  cookies.
- **Refresh token acotado a la pestaña**: en `sessionStorage`
  ([`src/auth/tokenStore.ts:1`](src/auth/tokenStore.ts:1)), no en `localStorage`;
  se pierde al cerrar la pestaña.
- **Limpieza en expiración**: el `onSessionExpired` de `createHttp` vacía tokens
  ([`src/App.tsx:32-34`](src/App.tsx:32)); el refresh de UI también limpia en caso de
  fallo ([`src/auth/AuthProvider.tsx:64-69`](src/auth/AuthProvider.tsx:64)).
- **Renovación deduplicada**: un único refresh en vuelo (`refreshPromise`,
  [`src/api/http.ts:69`](src/api/http.ts:69)) evita condiciones de carrera.
- **GIS con `cancel_on_tap_outside: true`**
  ([`src/auth/googleAuth.ts:105`](src/auth/googleAuth.ts:105)) y botón en español
  (`locale: 'es'`, línea 114); el prompt de One Tap se gestiona con un listener que
  registra cuando no se muestra (líneas 118-124).
- **Challenge de 2FA con expiración**: countdown de 1 s
  ([`src/pages/TwoFactor.tsx:41-55`](src/pages/TwoFactor.tsx:41)) y bloqueo del
  formulario al caducar (línea 141).
- **Límite de intentos del backend**: el cliente mapea el 429 del endpoint de 2FA
  ([`src/pages/TwoFactor.tsx:81-82`](src/pages/TwoFactor.tsx:81)); la política de
  intentos es del backend.
- **Modo desarrollo condicionado por configuración**: el formulario de correo y los
  tokens de pago de prueba solo aparecen si `VITE_DEV_LOGIN` es verdadero
  ([`src/pages/Login.tsx:45, 86`](src/pages/Login.tsx:45),
  [`src/config/runtime.ts:60`](src/config/runtime.ts:60)).

> Los textos de UI citados (`es.login.*`, `es.twoFactor.*`) viven en
> [`src/i18n/es.ts`](src/i18n/es.ts:34) y [`src/i18n/es.ts:44`](src/i18n/es.ts:44).

---

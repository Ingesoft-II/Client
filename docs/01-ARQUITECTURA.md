# Arquitectura — Killer Protocol (Cliente Web)

---

## 1. Visión general

El **Killer Protocol — Launcher** es un cliente web (SPA) que sirve de interfaz para el
backend de microservicios del juego: permite iniciar sesión con Google (con reto 2FA por
correo), buscar partidas en un lobby con polling del ticket de matchmaking, consultar
progreso y estadísticas, gestionar la tienda e inventario, reportar jugadores y —para
quienes tienen el rol `MODERATOR`— resolver reportes con sanciones.

**Stack** (verificado en [`package.json`](package.json:17)):

| Tecnología | Versión | Uso |
|---|---|---|
| React | `^18.3.1` | UI declarativa con hooks (`react`, `react-dom`) |
| TypeScript | `^5.6.2` | Tipado estático; tipos compartidos en [`src/api/types.ts`](src/api/types.ts:1) |
| Vite | `^5.4.8` | Build y dev server (puerto **5173**, [`vite.config.ts`](vite.config.ts:8)) |
| React Router | `^6.26.2` | Enrutado SPA (`BrowserRouter` + `Routes`, [`src/routes.tsx`](src/routes.tsx:1)) |
| TanStack React Query | `^5.59.0` | Estado del servidor: caché, reintentos e invalidación |
| MSW | `^2.4.9` | Mock Service Worker para pruebas sin backend real |

El código se organiza en capas: **configuración** → **API** → **autenticación** →
**páginas/componentes** → **shell de aplicación** ([`src/App.tsx`](src/App.tsx:44) y
[`src/routes.tsx`](src/routes.tsx:32)), con un punto de entrada en
[`src/main.tsx`](src/main.tsx:6).

## 2. Mapa de capas

```mermaid
graph TD
    subgraph CONFIG["Configuración"]
        RUNTIME["src/config/runtime.ts<br/>resolveAppConfig / getApiUrl"]
    end

    subgraph API["Capa API (única que conoce URLs del backend)"]
        HTTP["src/api/http.ts<br/>createHttp → HttpClient"]
        TYPES["src/api/types.ts<br/>tipos de dominio"]
        DOMINIOS["src/api/auth.ts · accounts.ts<br/>matchmaking.ts · progress.ts<br/>shop.ts · moderation.ts<br/>createXxxApi(http)"]
        HEALTH["src/api/health.ts<br/>/actuator/health"]
    end

    subgraph AUTH["Autenticación"]
        PROVIDER["src/auth/AuthProvider.tsx"]
        CTX["src/auth/AuthContext.ts · useAuth.ts"]
        GUARDS["src/auth/RequireAuth.tsx · RequireRole.tsx"]
        TOKENS["src/auth/tokenStore.ts"]
    end

    subgraph UI["Páginas y componentes"]
        PAGES["src/pages/ (Login, TwoFactor, Lobby, Profile,<br/>Matches, MatchDetail, Shop, Inventory,<br/>ModerationQueue, ModerationDetail, NotFound)"]
        COMPONENTS["src/components/ (AppLayout, Pagination,<br/>PurchaseDialog, ReportDialog, Toasts, XpBar,<br/>ErrorBoundary, LobbyStore)"]
        I18N["src/i18n/es.ts (textos UI en español)"]
    end

    subgraph SHELL["Shell de aplicación y enrutado"]
        APP["src/App.tsx<br/>composición: createHttp → QueryClient →<br/>AuthProvider → AppRoutes"]
        ROUTES["src/routes.tsx<br/>públicas / protegidas / moderación"]
    end

    subgraph TESTS["Pruebas"]
        MOCKS["src/mocks/handlers.ts · server.ts<br/>(MSW, contrato de pruebas)"]
    end

    RUNTIME -->|"baseUrl (getApiUrl)"| HTTP
    HTTP --> DOMINIOS
    TYPES -.->|"tipos"| DOMINIOS
    DOMINIOS -->|"HttpClient (inyección)"| APP
    HEALTH -->|"medición de latencia"| COMPONENTS
    TOKENS --> PROVIDER
    PROVIDER --> CTX
    CTX --> GUARDS
    APP --> ROUTES
    ROUTES --> GUARDS
    ROUTES --> PAGES
    PAGES --> DOMINIOS
    PAGES --> COMPONENTS
    PAGES --> I18N
    COMPONENTS --> I18N
    MOCKS -.->|"msw/node en tests"| API
```

**Regla central**: solo la capa `src/api` conoce las URLs y formatos del backend. El resto del código recibe instancias `HttpClient`/APIs por **inyección** desde
[`src/App.tsx`](src/App.tsx:29) a [`src/App.tsx`](src/App.tsx:42).

## 3. Estructura de directorios

| Directorio | Responsabilidad | Archivos clave |
|---|---|---|
| `src/api/` | Capa de acceso a la API: único lugar que conoce URLs, prefijo `/api/v1`, tokens y formatos del backend | [`http.ts`](src/api/http.ts:63) (cliente HTTP), [`types.ts`](src/api/types.ts:1), [`auth.ts`](src/api/auth.ts:13), [`accounts.ts`](src/api/accounts.ts:6), [`matchmaking.ts`](src/api/matchmaking.ts:10), [`progress.ts`](src/api/progress.ts:13), [`shop.ts`](src/api/shop.ts:19), [`moderation.ts`](src/api/moderation.ts:15), [`health.ts`](src/api/health.ts:3) |
| `src/auth/` | Autenticación y autorización: contexto, guardas y almacenamiento de tokens | [`AuthProvider.tsx`](src/auth/AuthProvider.tsx:26), [`AuthContext.ts`](src/auth/AuthContext.ts:18), [`useAuth.ts`](src/auth/useAuth.ts:5), [`RequireAuth.tsx`](src/auth/RequireAuth.tsx:4), [`RequireRole.tsx`](src/auth/RequireRole.tsx:5), [`tokenStore.ts`](src/auth/tokenStore.ts:1), [`googleAuth.ts`](src/auth/googleAuth.ts) |
| `src/components/` | Componentes reutilizables y el store externo del lobby | [`AppLayout.tsx`](src/components/AppLayout.tsx:6) (+ [`AppLayout.module.css`](src/components/AppLayout.module.css)), [`Pagination.tsx`](src/components/Pagination.tsx), [`PurchaseDialog.tsx`](src/components/PurchaseDialog.tsx), [`ReportDialog.tsx`](src/components/ReportDialog.tsx), [`Toasts.tsx`](src/components/Toasts.tsx), [`XpBar.tsx`](src/components/XpBar.tsx), [`ErrorBoundary.tsx`](src/components/ErrorBoundary.tsx), [`LobbyStore.ts`](src/components/LobbyStore.ts:69) |
| `src/pages/` | Una página por ruta de la aplicación | `Login.tsx`, `TwoFactor.tsx`, `Lobby.tsx`, `Profile.tsx`, `Matches.tsx`, `MatchDetail.tsx`, `Shop.tsx`, `Inventory.tsx`, `ModerationQueue.tsx`, `ModerationDetail.tsx`, `NotFound.tsx` |
| `src/config/` | Configuración en tiempo de ejecución | [`runtime.ts`](src/config/runtime.ts:44) (`resolveAppConfig`, `getApiUrl`) |
| `src/i18n/` | Textos de la interfaz en español (objeto `es`) | [`es.ts`](src/i18n/es.ts) |
| `src/mocks/` | Handlers MSW para pruebas (simulan el contrato) | [`handlers.ts`](src/mocks/handlers.ts:1), [`server.ts`](src/mocks/server.ts:1) |
| `src/tests/` | Pruebas Vitest + Testing Library | `api.test.ts`, `auth.test.tsx`, `lobby.test.tsx`, `moderation.test.tsx`, `progress.test.tsx`, `report.test.tsx`, `shop.test.tsx`, `components.test.tsx`, [`setup.ts`](src/tests/setup.ts:6) |
| raíz `src/` | Punto de entrada, shell y enrutado | [`main.tsx`](src/main.tsx:6), [`App.tsx`](src/App.tsx:44), [`routes.tsx`](src/routes.tsx:32) |

## 4. Composición de la aplicación

El arranque ocurre en dos momentos: **a nivel de módulo** (en [`src/App.tsx`](src/App.tsx:16)
a [`src/App.tsx`](src/App.tsx:42), se construyen el cliente HTTP y las APIs de dominio
una sola vez) y **en el componente `App`** (árbol de providers y rutas).

```mermaid
graph LR
    A["main.tsx<br/>createRoot + StrictMode"] --> B["App()"]
    B --> C1["getApiUrl()<br/>(src/config/runtime.ts:56)"]
    C1 --> C2["createHttp({ baseUrl, getRefreshToken,<br/>onSessionExpired }) (src/App.tsx:29-35)"]
    C2 --> C3["createAuthApi · createAccountsApi<br/>createMatchmakingApi · createProgressApi<br/>createShopApi · createModerationApi<br/>(src/App.tsx:37-42)"]
    C2 --> C4["tokenStore = createTokenStore()<br/>(src/App.tsx:27)"]
    B --> D["QueryClientProvider<br/>(retry: 1, staleTime: 30_000)<br/>(src/App.tsx:18-25, 47)"]
    D --> E["BrowserRouter<br/>(src/App.tsx:48)"]
    E --> F["AuthProvider<br/>http · authApi · accountsApi<br/>(src/App.tsx:49)"]
    F --> G["AppRoutes<br/>(src/App.tsx:50-57)"]
    G --> H["AppLayout → Routes<br/>(src/routes.tsx:41-127)"]
    B -.->|"envuelve todo"| I["ErrorBoundary<br/>(src/App.tsx:46)"]
```

Detalles del orden de montaje (todo en [`src/App.tsx`](src/App.tsx:44)):

1. `API_URL = getApiUrl()` resuelve la configuración en runtime (línea 16).
2. `queryClient = new QueryClient(...)` con `retry: 1` y `staleTime: 30_000`
   (líneas 18-25).
3. `tokenStore = createTokenStore()` (línea 27).
4. `http = createHttp({ baseUrl: API_URL, getRefreshToken, onSessionExpired })`
   (líneas 29-35): el `onSessionExpired` limpia el token store.
5. Una instancia de API por dominio a partir del mismo `http` (líneas 37-42).
6. El componente `App` monta el árbol `ErrorBoundary → QueryClientProvider →
   BrowserRouter → AuthProvider → AppRoutes` (líneas 44-62). Las APIs se pasan por
   props (inyección) a `AuthProvider` y `AppRoutes`.

El punto de entrada [`src/main.tsx`](src/main.tsx:6) renderiza `<App />` dentro de
`<StrictMode>` con `createRoot`.

## 5. Capa API

### 5.1 Fábricas por dominio

Cada dominio tiene su módulo con una **fábrica** `createXxxApi(http)` que recibe el
`HttpClient` por parámetro; no existe ninguna URL dentro de estos módulos salvo el
prefijo `/api/v1` y las rutas relativas:

| Fábrica | Archivo | Devuelve |
|---|---|---|
| `createAuthApi` | [`src/api/auth.ts:13`](src/api/auth.ts:13) | `google`, `verify2fa`, `refresh`, `logout` |
| `createAccountsApi` | [`src/api/accounts.ts:6`](src/api/accounts.ts:6) | `me`, `updateDisplayName`, `getPublicPlayers` |
| `createMatchmakingApi` | [`src/api/matchmaking.ts:10`](src/api/matchmaking.ts:10) | `createTicket`, `getTicket`, `cancelTicket`, `getActiveMatch` |
| `createProgressApi` | [`src/api/progress.ts:13`](src/api/progress.ts:13) | `me`, `getPlayer`, `getMatches`, `getMatch` |
| `createShopApi` | [`src/api/shop.ts:19`](src/api/shop.ts:19) | `getCatalog`, `getInventory`, `purchase`, `getPurchases`, `equip` |
| `createModerationApi` | [`src/api/moderation.ts:15`](src/api/moderation.ts:15) | `createReport`, `getMyReports`, `getReports`, `getReport`, `applySanction`, `dismissReport` |

Además, [`src/api/health.ts`](src/api/health.ts:3) exporta `HEALTH_PATH = '/actuator/health'`
y un medidor de latencia (`createLatencyMeasurer`, `measureLatencyMs` con mediana de 3
muestras, [`src/api/health.ts:38`](src/api/health.ts:38)).

### 5.2 El cliente HTTP único

`createHttp` ([`src/api/http.ts:63`](src/api/http.ts:63)) devuelve un objeto
`HttpClient` con:

- **`base`**: URL base normalizada (sin barras finales), por defecto
  `http://localhost:8080` ([`src/api/http.ts:56`](src/api/http.ts:56)).
- **`tokens`**: getter/setter del access token en memoria y `clear()`.
- **`request<T>(path, options)`**: petición genérica que añade `Content-Type:
  application/json`, el header `Authorization: Bearer` cuando `auth` es verdadero
  (por defecto) y serializa el cuerpo a JSON ([`src/api/http.ts:135-183`](src/api/http.ts:135)).
- **`refresh()`**: renovación del access token contra `${API_PREFIX}/auth/refresh`.

Características clave:

- **Prefijo `/api/v1`** en todas las rutas de negocio
  ([`src/api/http.ts:57`](src/api/http.ts:57), y constantes `API` en cada módulo,
  p. ej. [`src/api/auth.ts:11`](src/api/auth.ts:11)).
- **Respuestas 204** → `undefined` ([`src/api/http.ts:157`](src/api/http.ts:157)).
- **Refresh automático en 401**: si una petición autenticada recibe 401, se llama a
  `refresh()` y se reintenta una vez; si el refresh falla o el reintento vuelve a dar
  401, se limpian los tokens y se invoca `onSessionExpired`
  ([`src/api/http.ts:159-176`](src/api/http.ts:159)).
- **Deduplicación de refresh**: `refreshPromise` garantiza que varias peticiones
  concurrentes en 401 compartan una única llamada de refresh
  ([`src/api/http.ts:69`](src/api/http.ts:69), [`src/api/http.ts:81-106`](src/api/http.ts:81)).
- **Errores tipados**: `ApiError` con `status`, `title`, `detail`, `type`, `errors`
  ([`src/api/http.ts:11`](src/api/http.ts:11)); fallos de red → `NetworkError` con
  `status: 0` ([`src/api/http.ts:29`](src/api/http.ts:29)). El cuerpo se parsea como
  RFC 7807 (`application/problem+json`, con fallback a JSON crudo,
  [`src/api/http.ts:108-133`](src/api/http.ts:108)).

El contrato completo de endpoints y tipos está en
[`docs/02-API-CONTRATO.md`](docs/02-API-CONTRATO.md).

## 6. Autenticación y autorización

Resumen; el detalle de los flujos vive en `docs/04-AUTENTICACION.md`.

- **`AuthProvider`** ([`src/auth/AuthProvider.tsx:26`](src/auth/AuthProvider.tsx:26))
  mantiene el estado `player` y `initializing`, y expone por contexto: `signIn`
  (línea 32), `signOut` (línea 41), `refreshTokens` (línea 55) y `restoreSession`
  (línea 73). Durante la inicialización muestra un estado de carga
  (`data-testid="auth-loading"`, línea 110).
- **Restauración de sesión**: al montar, `restoreSession` intenta renovar los tokens
  con el `refreshToken` persistido y, si tiene éxito, carga el perfil con
  `accountsApi.me()` ([`src/auth/AuthProvider.tsx:73-95`](src/auth/AuthProvider.tsx:73)).
- **Almacenamiento de tokens** ([`src/auth/tokenStore.ts:1`](src/auth/tokenStore.ts:1)):
  el **access token vive en memoria** (variable de módulo, no se persiste) y el
  **refresh token en `sessionStorage`** con la clave `kp.refreshToken`
  ([`src/auth/tokenStore.ts:1`](src/auth/tokenStore.ts:1)).
- **`AuthContext` / `useAuth`** ([`src/auth/AuthContext.ts:18`](src/auth/AuthContext.ts:18),
  [`src/auth/useAuth.ts:5`](src/auth/useAuth.ts:5)): `useAuth` lanza un error si se usa
  fuera de `<AuthProvider>` (línea 8). El valor expone `player`, `isAuthenticated`,
  `isModerator` (derivado de `roles.includes('MODERATOR')`,
  [`src/auth/AuthProvider.tsx:101`](src/auth/AuthProvider.tsx:101)).
- **Guardas de ruta**:
  - [`RequireAuth`](src/auth/RequireAuth.tsx:4): si no está autenticado, redirige a
    `/login` guardando la ubicación original (`state.from`, línea 9).
  - [`RequireRole`](src/auth/RequireRole.tsx:5): si el rol requerido es `MODERATOR` y
    el usuario no lo es, redirige a `/lobby` (línea 14).
- **Login con Google**: [`src/auth/googleAuth.ts`](src/auth/googleAuth.ts) gestiona la
  integración; el flujo completo (Google → 2FA por correo → sesión) se documenta en
  `docs/03-FLUJOS.md` y `docs/04-AUTENTICACION.md`.
- **`AppLayout`** ([`src/components/AppLayout.tsx:6`](src/components/AppLayout.tsx:6))
  consume el contexto para mostrar la barra de navegación (con el enlace de
  moderación solo si `isModerator`, línea 34) y el botón de logout (línea 43).

## 7. Estado del servidor y datos

### 7.1 TanStack React Query

- Un único `QueryClient` por aplicación con `retry: 1` y `staleTime: 30_000`
  ([`src/App.tsx:18-25`](src/App.tsx:18)).
- Cada página usa `useQuery` con claves de query jerárquicas y sus parámetros:
  - Tienda: `['shop', 'catalog', page, type]`
    ([`src/pages/Shop.tsx:26`](src/pages/Shop.tsx:26)), `['shop', 'inventory']`
    ([`src/pages/Inventory.tsx:18`](src/pages/Inventory.tsx:18)).
  - Progreso: `['progress', 'me']` ([`src/pages/Profile.tsx:13`](src/pages/Profile.tsx:13)),
    `['progress', 'matches', page, mode]`
    ([`src/pages/Matches.tsx:26`](src/pages/Matches.tsx:26)), `['progress', 'match', partidaId]`
    ([`src/pages/MatchDetail.tsx:32`](src/pages/MatchDetail.tsx:32)).
  - Cuentas: `['accounts', 'public', ids]`
    ([`src/pages/MatchDetail.tsx:46`](src/pages/MatchDetail.tsx:46)).
  - Moderación: `['moderation', 'reports', page, status]`
    ([`src/pages/ModerationQueue.tsx:35`](src/pages/ModerationQueue.tsx:35)),
    `['moderation', 'report', reportId]`
    ([`src/pages/ModerationDetail.tsx:54`](src/pages/ModerationDetail.tsx:54)).
- **Invalidación tras mutaciones**: `queryClient.invalidateQueries` con prefijo de
  clave para refrescar listas y vistas relacionadas:
  - Compra: invalida `['shop', 'catalog']` y `['shop', 'inventory']`
    ([`src/pages/Shop.tsx:36-37`](src/pages/Shop.tsx:36)).
  - Equipar: invalida `['shop', 'inventory']`
    ([`src/pages/Inventory.tsx:26`](src/pages/Inventory.tsx:26)).
  - Sancionar/descartar: invalida `['moderation']`
    ([`src/pages/ModerationDetail.tsx:78`](src/pages/ModerationDetail.tsx:78),
    [`src/pages/ModerationDetail.tsx:99`](src/pages/ModerationDetail.tsx:99)).

### 7.2 LobbyStore (matchmaking)

El estado efímero de búsqueda de partida **no** vive en React Query ni en un estado
global: [`src/components/LobbyStore.ts:69`](src/components/LobbyStore.ts:69)
(`createLobbyStore`) implementa un **store externo con pub/sub** (conjunto de
listeners, [`src/components/LobbyStore.ts:81`](src/components/LobbyStore.ts:81),
[`src/components/LobbyStore.ts:181`](src/components/LobbyStore.ts:181)):

- **Estados** (`LobbyState`): `IDLE | SEARCHING | MATCHED | CANCELLED | EXPIRED`
  ([`src/components/LobbyStore.ts:4`](src/components/LobbyStore.ts:4)).
- **Polling** del ticket: **1.5 s** en condiciones normales
  (`DEFAULT_POLL_INTERVAL_MS = 1500`, [`src/components/LobbyStore.ts:48`](src/components/LobbyStore.ts:48))
  y **3 s** si la conexión es inestable
  (`DEFAULT_UNSTABLE_POLL_INTERVAL_MS = 3000`,
  [`src/components/LobbyStore.ts:49`](src/components/LobbyStore.ts:49)); la
  inestabilidad se detecta con **3 errores consecutivos**
  (`DEFAULT_UNSTABLE_THRESHOLD = 3`, [`src/components/LobbyStore.ts:50`](src/components/LobbyStore.ts:50))
  y se reactiva al recuperar ([`src/components/LobbyStore.ts:145-156`](src/components/LobbyStore.ts:145)).
- La página [`src/pages/Lobby.tsx`](src/pages/Lobby.tsx) se suscribe al store y
  consume sus métodos (`startSearch`, `cancelSearch`, `checkActiveMatch`).

### 7.3 Listados paginados

Los listados (catálogo, historial de partidas, cola de reportes) usan
`PaginatedResponse<T>` con `page` (base 0) y `size` (por defecto 20, p. ej.
`PAGE_SIZE = 20` en [`src/pages/Shop.tsx:11`](src/pages/Shop.tsx:11)), renderizados
con el componente [`Pagination`](src/components/Pagination.tsx).

## 8. Rutas y páginas

Definidas en [`src/routes.tsx`](src/routes.tsx:32), todas dentro de `<AppLayout>`
(línea 41).

| Ruta | Componente | Guarda | Propósito |
|---|---|---|---|
| `/login` | [`Login`](src/pages/Login.tsx) | Pública | Inicio de sesión con Google (y login de desarrollo) |
| `/2fa` | [`TwoFactor`](src/pages/TwoFactor.tsx) | Pública | Verificación del código 2FA por correo |
| `/lobby` | [`Lobby`](src/pages/Lobby.tsx) | `RequireAuth` | Buscar/cancelar partidas; ver partida activa |
| `/profile` | [`Profile`](src/pages/Profile.tsx) | `RequireAuth` | Progreso propio (nivel, XP, estadísticas) |
| `/matches` | [`Matches`](src/pages/Matches.tsx) | `RequireAuth` | Historial de partidas paginado con filtro `mode` |
| `/matches/:partidaId` | [`MatchDetail`](src/pages/MatchDetail.tsx) | `RequireAuth` | Detalle de partida; reporta jugadores desde aquí |
| `/shop` | [`Shop`](src/pages/Shop.tsx) | `RequireAuth` | Catálogo de artículos con filtro por tipo y compra |
| `/inventory` | [`Inventory`](src/pages/Inventory.tsx) | `RequireAuth` | Inventario personal; equipar artículos |
| `/moderation` | [`ModerationQueue`](src/pages/ModerationQueue.tsx) | `RequireAuth` + `RequireRole role="MODERATOR"` | Cola de reportes con filtros |
| `/moderation/reports/:reportId` | [`ModerationDetail`](src/pages/ModerationDetail.tsx) | `RequireAuth` + `RequireRole role="MODERATOR"` | Detalle del reporte; sancionar o descartar |
| `/403` | [`NotFound`](src/pages/NotFound.tsx) | Pública | Página de acceso denegado |
| `/` | `Navigate → /lobby` | — | Redirección inicial (línea 124) |
| `*` | [`NotFound`](src/pages/NotFound.tsx) | Pública | Ruta no encontrada (404) |

Evidencia de las guardas: rutas públicas en
[`src/routes.tsx:44-45`](src/routes.tsx:44); protegidas en
[`src/routes.tsx:48-99`](src/routes.tsx:48); moderación con
`RequireRole role="MODERATOR"` en [`src/routes.tsx:102-121`](src/routes.tsx:102);
redirecciones y 404 en [`src/routes.tsx:124-126`](src/routes.tsx:124).

## 9. Configuración en tiempo de ejecución

La configuración se resuelve **en el navegador**, con prioridad decreciente:

1. **`window.__APP_CONFIG__`** (objeto global, clave `__APP_CONFIG__`,
   [`src/config/runtime.ts:11`](src/config/runtime.ts:11)).
2. **`import.meta.env`** (variables `VITE_API_URL`, `VITE_GOOGLE_CLIENT_ID`,
   `VITE_DEV_LOGIN`).
3. **`DEFAULT_API_URL = 'http://localhost:8080'`**
   ([`src/config/runtime.ts:13`](src/config/runtime.ts:13)) para la URL del API.

`resolveAppConfig` ([`src/config/runtime.ts:44`](src/config/runtime.ts:44)) aplica
esta cascada (`firstNonEmpty`, línea 47) y elimina la barra final de la URL
(`stripTrailingSlash`, líneas 40-42). Expones: `getApiUrl()` (línea 56),
`isDevLoginEnabled()` (línea 60) y `getGoogleClientId()` (línea 64).

Mecanismo de despliegue:

- [`index.html`](index.html:9) carga `/runtime-config.js` con `<script>` antes del
  bundle, de modo que `window.__APP_CONFIG__` existe antes de que se resuelva la
  configuración.
- [`nginx.conf`](nginx.conf:21) sirve `runtime-config.js` con `Cache-Control:
  no-store` (para que un cambio de entorno surta efecto sin recompilar) y el
  `index.html` con `no-cache` ([`nginx.conf`](nginx.conf:17)).

En pruebas, [`vite.config.ts`](vite.config.ts:15) fija `VITE_DEV_LOGIN=true`,
`VITE_GOOGLE_CLIENT_ID=''` y `VITE_API_URL='http://localhost:8080'`.

## 10. Decisiones de diseño y trade-offs

| Decisión | Justificación (evidencia en el código) | Referencia |
|---|---|---|
| **Capa API aislada**: solo `src/api` conoce URLs y formatos del backend | Cada módulo exporta una fábrica `createXxxApi(http)`; la composición central crea `http` una vez y lo inyecta en todas las APIs y páginas | [`src/api/http.ts:63`](src/api/http.ts:63), [`src/App.tsx:29-42`](src/App.tsx:29), [`README.md:61`](README.md:61) |
| **Cliente HTTP único con refresh automático y deduplicación** | Un solo punto maneja 401, reintento y limpieza de sesión; `refreshPromise` evita rachas de refresh concurrentes | [`src/api/http.ts:63`](src/api/http.ts:63), [`src/api/http.ts:69`](src/api/http.ts:69), [`src/api/http.ts:159`](src/api/http.ts:159) |
| **TanStack React Query para estado del servidor** | `QueryClient` con `retry: 1` (reintento único) y `staleTime: 30_000` (evita re-fetch en navegación rápida); invalidaciones por prefijo tras mutaciones | [`src/App.tsx:18-25`](src/App.tsx:18), [`src/pages/Shop.tsx:36-37`](src/pages/Shop.tsx:36), [`src/pages/Inventory.tsx:26`](src/pages/Inventory.tsx:26) |
| **Auth con access token en memoria y refresh token en `sessionStorage`** | El access token no se persiste (menor superficie de exposición); el refresh en `sessionStorage` (`kp.refreshToken`) permite restaurar sesión al recargar sin exponerla a otras pestañas | [`src/auth/tokenStore.ts:1`](src/auth/tokenStore.ts:1), [`src/auth/AuthProvider.tsx:73-95`](src/auth/AuthProvider.tsx:73) |
| **Guardas de ruta declarativas** | `RequireAuth` protege páginas privadas; `RequireRole` restringe moderación al rol `MODERATOR`, con redirecciones explícitas (`/login`, `/lobby`) | [`src/auth/RequireAuth.tsx:4`](src/auth/RequireAuth.tsx:4), [`src/auth/RequireRole.tsx:5`](src/auth/RequireRole.tsx:5), [`src/routes.tsx:102-121`](src/routes.tsx:102) |
| **LobbyStore externo con pub/sub y polling 1.5 s/3 s** | El ciclo de búsqueda (ticket, temporizador, conexión inestable) es efímero y no necesita caché de servidor; un store con suscripción evita estado global y timers huérfanos (`dispose`) | [`src/components/LobbyStore.ts:4`](src/components/LobbyStore.ts:4), [`src/components/LobbyStore.ts:48-50`](src/components/LobbyStore.ts:48) |
| **Configuración en runtime con cascada** | `window.__APP_CONFIG__` tiene prioridad sobre `import.meta.env` y un fallback por defecto, permitiendo cambiar `apiUrl` sin recompilar; nginx lo sirve con `no-store` | [`src/config/runtime.ts:44-54`](src/config/runtime.ts:44), [`index.html:9`](index.html:9), [`nginx.conf:21`](nginx.conf:21) |
| **i18n centralizado en español** | Todos los textos de UI (páginas, diálogos, toasts, errores) viven en el objeto `es`, facilitando revisión y traducción | [`src/i18n/es.ts`](src/i18n/es.ts) |
| **CSS Modules por componente** | Estilos encapsulados y sin colisiones globales (`AppLayout.module.css` importado como `styles`) | [`src/components/AppLayout.tsx:4`](src/components/AppLayout.tsx:4), [`src/components/AppLayout.module.css`](src/components/AppLayout.module.css) |
| **MSW como contrato de pruebas** | Los handlers simulan el contrato por dominio; `setupServer` + `onUnhandledRequest: 'error'` hace que cualquier petición no simulada falle, protegiendo el contrato | [`src/mocks/handlers.ts`](src/mocks/handlers.ts:1), [`src/mocks/server.ts`](src/mocks/server.ts:1), [`src/tests/setup.ts:6`](src/tests/setup.ts:6) |
| **Pruebas con Vitest + Testing Library** | `test.globals`, `environment: 'jsdom'`, setup con MSW y cobertura v8; scripts `test`, `test:coverage`, `lint`, `format` | [`vite.config.ts:10-31`](vite.config.ts:10), [`package.json:10`](package.json:10) |
| **Dev server en 5173** | Puerto fijo para el desarrollo local y el despliegue Docker (5173→80) | [`vite.config.ts:8`](vite.config.ts:8), [`README.md:89`](README.md:89) |

## 11. Referencias cruzadas

- **Contrato de API** (endpoints, tipos, errores): [`docs/02-API-CONTRATO.md`](docs/02-API-CONTRATO.md).
- **Flujos** (login 2FA, matchmaking, compras, reportes): `docs/03-FLUJOS.md`.
- **Autenticación y autorización** (detalle de tokens y guardas): `docs/04-AUTENTICACION.md`.
- **Regla arquitectónica del repositorio**: [`README.md`](README.md:61) — "Solo `src/api`
  conoce las URLs y formatos del backend".

---

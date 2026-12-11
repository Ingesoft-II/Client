# Pruebas — Killer Protocol (Cliente Web)

---

## 1. Resumen

El cliente web "Killer Protocol — Launcher" no se prueba contra un backend real: la
integración **UI ↔ capa API** se verifica con **MSW (Mock Service Worker)** interceptando
las peticiones HTTP en Node. El stack de testing es:

| Tecnología | Versión | Rol |
|---|---|---|
| Vitest | `^2.1.1` (`package.json:43`) | Runner de pruebas, watch y cobertura |
| jsdom | `^25.0.1` (`package.json:37`) | DOM simulado (`environment: 'jsdom'`) |
| @testing-library/react | `^16.0.1` (`package.json:26`) | Montaje de componentes y consultas |
| @testing-library/user-event | `^14.6.14` (`package.json:27`) | Interacción de usuario realista |
| @testing-library/jest-dom | `^6.5.0` (`package.json:25`) | Matchers de DOM (`toBeInTheDocument`, etc.) |
| MSW | `^2.4.9` (`package.json:38`) | Servidor de mocks de red (handlers por dominio) |

**Objetivo**: probar la integración entre la UI (React) y la capa API (`src/api/`) **sin
backend real**, simulando todos los endpoints del contrato documentado en
[`docs/02-API-CONTRATO.md`](docs/02-API-CONTRATO.md) y verificando la arquitectura de capas
descrita en [`docs/01-ARQUITECTURA.md`](docs/01-ARQUITECTURA.md). La cobertura la agrupan
**8 archivos de test** en `src/tests/`.

## 2. Configuración de Vitest (`vite.config.ts:10-31`)

El bloque `test` vive dentro de [`vite.config.ts`](vite.config.ts:10) (importado desde
`vitest/config`, [`vite.config.ts:1`](vite.config.ts:1)):

| Configuración | Valor | Línea | Efecto |
|---|---|---|---|
| `globals: true` | `true` | [`vite.config.ts:11`](vite.config.ts:11) | `describe`/`it`/`expect` disponibles sin import (los archivos igualmente los importan explícitamente) |
| `environment: 'jsdom'` | `'jsdom'` | [`vite.config.ts:12`](vite.config.ts:12) | DOM simulado para renderizar componentes |
| `setupFiles` | `'./src/tests/setup.ts'` | [`vite.config.ts:13`](vite.config.ts:13) | Ejecuta el setup global (MSW + cleanup) |
| `include` | `src/**/*.{test,spec}.{js,mjs,cjs,ts,mts,cts,jsx,tsx}` | [`vite.config.ts:14`](vite.config.ts:14) | Qué archivos se tratan como pruebas |
| `env` fijos | ver abajo | [`vite.config.ts:15-19`](vite.config.ts:15-19) | Entorno determinista de pruebas |
| `coverage` | provider `v8`, reporters `text/json/html`, exclusiones | [`vite.config.ts:20-29`](vite.config.ts:20-29) | Métricas de cobertura |

### 2.1 Variables de entorno fijas (`vite.config.ts:15-19`)

```ts
env: {
  VITE_DEV_LOGIN: 'true',
  VITE_GOOGLE_CLIENT_ID: '',
  VITE_API_URL: 'http://localhost:8080'
}
```

- **`VITE_DEV_LOGIN: 'true'`** — habilita el **login de desarrollo** en la página de Login,
  permitiendo probar el flujo `correo → challengeId → /2fa` sin dependencias externas
  (verificado en `src/tests/auth.test.tsx:64-77`: el formulario usa
  "correo (modo desarrollo)" y "entrar (dev)").
- **`VITE_GOOGLE_CLIENT_ID: ''`** — desactiva el botón de Google, evitando dependencias de
  Google en pruebas.
- **`VITE_API_URL: 'http://localhost:8080'`** — apunta la capa HTTP a la **misma base** que
  usan los handlers de MSW (`handlers.ts:28`), de modo que las peticiones reales del cliente
  queden interceptadas.

### 2.2 Cobertura (`vite.config.ts:20-29`)

- Provider: **`v8`** ([`vite.config.ts:21`](vite.config.ts:21)).
- Reporters: **`text`, `json`, `html`** ([`vite.config.ts:22`](vite.config.ts:22)).
- Exclusiones ([`vite.config.ts:23-29`](vite.config.ts:23-29)): `node_modules/`,
  `src/tests/`, `**/*.d.ts`, `**/*.config.*` y `**/measurePerformance.js`.
- El dev server de la aplicación usa el puerto **5173**
  ([`vite.config.ts:8`](vite.config.ts:8)); no interfiere con las pruebas.

## 3. Setup de pruebas (`src/tests/setup.ts`)

El archivo de setup global ([`src/tests/setup.ts`](src/tests/setup.ts)) hace tres cosas:

1. **Matchers de DOM**: `import '@testing-library/jest-dom/vitest'`
   ([`src/tests/setup.ts:1`](src/tests/setup.ts:1)) — habilita `toBeInTheDocument`,
   `toHaveTextContent`, `toBeDisabled`, etc.
2. **Servidor MSW**: `beforeAll(() => server.listen({ onUnhandledRequest: 'error' }))`
   ([`src/tests/setup.ts:6`](src/tests/setup.ts:6)).
3. **Limpieza por prueba**: `afterEach` ejecuta `cleanup()` (desmonta componentes de
   Testing Library) y `server.resetHandlers()` (descarta los handlers temporales añadidos
   con `server.use`) ([`src/tests/setup.ts:8-11`](src/tests/setup.ts:8-11));
   `afterAll` cierra el servidor con `server.close()`
   ([`src/tests/setup.ts:13`](src/tests/setup.ts:13)).

### 3.1 La regla de oro: `onUnhandledRequest: 'error'`

Al iniciar el servidor con `{ onUnhandledRequest: 'error' }`, **cualquier request que no
tenga un handler mockeado hace FALLAR la prueba**. Esto garantiza que ningún test dependa
de una respuesta accidental del mundo real: los handlers deben cubrir todo lo que el
componente o la capa API invoquen. Si una prueba monta un componente que llama a un
endpoint sin handler, el error la delata de inmediato.

### 3.2 Ciclo de vida de una prueba

```mermaid
flowchart TD
    A["Vitest arranca el worker<br/>y ejecuta setupFiles: src/tests/setup.ts"] --> B["Carga matchers<br/>jest-dom (setup.ts:1)"]
    B --> C["beforeAll:<br/>server.listen({ onUnhandledRequest: 'error' })<br/>(setup.ts:6)"]
    C --> D["Cada prueba (it)<br/>monta el componente con Testing Library"]
    D --> E["server.use(...) si se<br/>necesita un handler temporal"]
    E --> F["Ejecución de la prueba:<br/>userEvent + expect(...)<br/>sobre data-testid y textos"]
    F --> G{"¿Alguna request<br/>sin handler?"}
    G -->|"Sí"| H["MSW marca error:<br/>la prueba FALLA<br/>(onUnhandledRequest: 'error')"]
    G -->|"No"| I["afterEach:<br/>cleanup() + server.resetHandlers()<br/>(setup.ts:8-11)"]
    I --> J{"¿Quedan pruebas<br/>en el archivo?"}
    J -->|"Sí"| D
    J -->|"No"| K["afterAll:<br/>server.close()<br/>(setup.ts:13)"]
    K --> L["Resultado final"]
```

## 4. MSW: handlers y estado (`src/mocks/`)

### 4.1 Servidor (`src/mocks/server.ts`)

El servidor se crea una sola vez con todos los handlers:

```ts
export const server = setupServer(...handlers)
```

(`src/mocks/server.ts:4`), importando `handlers` desde [`src/mocks/handlers.ts`](src/mocks/handlers.ts:1).
Este módulo `server` se exporta y se usa tanto en el setup (`setup.ts:4`) como en las
pruebas para añadir handlers temporales con `server.use(...)`
(p. ej. `src/tests/api.test.ts:10`, `src/tests/lobby.test.tsx:117-125`).

### 4.2 Handlers por dominio (`src/mocks/handlers.ts`)

Los handlers se agrupan por dominio y se concatenan en la exportación `handlers`
([`src/mocks/handlers.ts:990-997`](src/mocks/handlers.ts:990-997)). La base y el prefijo
son fijos:

- `BASE = 'http://localhost:8080'` ([`src/mocks/handlers.ts:28`](src/mocks/handlers.ts:28)) —
  coincide con `VITE_API_URL` del entorno de pruebas.
- `API = '/api/v1'` ([`src/mocks/handlers.ts:29`](src/mocks/handlers.ts:29)) — mismo prefijo
  del contrato ([`docs/02-API-CONTRATO.md`](docs/02-API-CONTRATO.md), sección 2.1).
- Todas las respuestas de error de negocio usan `application/problem+json` a través del
  helper `problem()` ([`src/mocks/handlers.ts:224-229`](src/mocks/handlers.ts:224-229)),
  igual que el contrato.

| Dominio | Handlers | Líneas | Qué simulan |
|---|---|---|---|
| Auth + cuentas | `googleHandlers` | 235-349 | `POST /auth/google` (devuelve challenge `c-1`, 250), `POST /auth/2fa/verify` (401 si el código ≠ `123456`), `POST /auth/refresh`, `POST /auth/logout` (204), `GET /accounts/me` (401 sin token), `GET /accounts/public` |
| Salud | `healthHandlers` | 351-355 | `GET /actuator/health` (`{ status: 'UP' }`), usada por la medición de latencia del lobby |
| Matchmaking | `matchmakingHandlers` | 357-425 | `POST /matchmaking/tickets` (202), `GET /matchmaking/tickets/:id`, `DELETE /matchmaking/tickets/:id` (204), `GET /matchmaking/players/me/active-match` (404 por defecto) |
| Progreso | `progressHandlers` | 427-596 | `GET /progress/me`, `GET /progress/players/:id`, `GET /progress/me/matches` (paginado + filtro por modo), `GET /progress/matches/:partidaId` |
| Tienda | `shopHandlers` | 598-791 | `GET /shop/catalog` (paginado + filtro), `GET /shop/inventory`, `POST /shop/purchases` (idempotencia, 402/409/422/503), `GET /shop/purchases`, `PUT /shop/inventory/equipped` |
| Moderación | `moderationHandlers` | 793-988 | `POST /moderation/reports` (422 auto-reporte/no-compartieron-partida, 409 duplicado, 429 límite), `GET /moderation/reports/mine`, `GET /moderation/reports` (403 si no es moderador), `GET /moderation/reports/:id` (403/404), `POST .../sanction` (409 si ya resuelto), `POST .../dismiss` (409) |

### 4.3 Estado mutable global y helpers de control

Los handlers comparten **estado mutable global** (variables `let` al inicio del archivo,
[`src/mocks/handlers.ts:93-102`](src/mocks/handlers.ts:93-102)) que las pruebas controlan
con helpers exportados. Esto permite preparar escenarios deterministas (p. ej. "el reporte
ya existe", "el inventario está vacío", "este token es de moderador"):

| Helper | Línea | Propósito |
|---|---|---|
| `setMockInventoryEmpty()` | 168 | Vacía el inventario simulado |
| `resetMockState()` | 172 | Restaura **todo** el estado global a los valores por defecto (jugador, sesión, participantes, reportes, catálogo, inventario, idempotencia) |
| `setMockSessionPlayerId(id)` | 196 | Define el jugador de la sesión (afecta `reporterId` en reportes) |
| `setMockMatchParticipants(ids)` | 200 | Define los participantes de la partida (valida "no compartieron partida", 422) |
| `setMockReportedPairs(pairs)` | 204 | Semilla de pares ya reportados (valida 409 duplicado) |
| `setMockReportCount(n)` | 208 | Define el contador de reportes (429 con ≥ 10) |
| `setMockReports(reports)` | 212 | Reemplaza la cola de reportes simulados |
| `setMockModeratorToken(token)` | 216 | Define el token de moderador; el handler lo compara para conceder/denegar acceso (`isMockModeratorRequest`, 220-222) |
| `setMockPlayer(player)` | 231 | Reemplaza el perfil devuelto por `GET /accounts/me` |

### 4.4 Errores simulados

- **Pagos**: el handler de compras devuelve **402** (`tok_declined`, "Pago rechazado") y
  **503** (`tok_timeout`, "Servicio no disponible") como `problem+json`
  ([`src/mocks/handlers.ts:677-688`](src/mocks/handlers.ts:677-688)).
- **409 en cancelación de ticket**: el lobby lo simula en pruebas lanzando un error con
  `status: 409` desde un stub (`src/tests/lobby.test.tsx:195-215` y `414-437`), verificando
  que el ciclo pasa a `MATCHED` en vez de cancelarse.
- **409 en sanción/descarte**: el handler devuelve 409 "El reporte ya fue resuelto." si el
  reporte no está `OPEN`
  ([`src/mocks/handlers.ts:930-937`](src/mocks/handlers.ts:930-937) y
  [`968-975`](src/mocks/handlers.ts:968-975)).
- **422/429 en reportes**: auto-reporte, no compartieron partida, motivo inválido y límite
  de 10 reportes/día
  ([`src/mocks/handlers.ts:810-850`](src/mocks/handlers.ts:810-850)).

### 4.5 Tokens de prueba (elementos de prueba)

Estos valores **no son secretos ni credenciales reales**: son elementos fijos definidos en
los mocks para provocar respuestas concretas:

| Token | Significado | Dónde |
|---|---|---|
| `tok_ok` | Pago aceptado (compra exitosa) | [`src/tests/shop.test.tsx:149`](src/tests/shop.test.tsx:149), [`231`](src/tests/shop.test.tsx:231), [`257`](src/tests/shop.test.tsx:257) |
| `tok_declined` | Pago rechazado → **402** | [`src/mocks/handlers.ts:677`](src/mocks/handlers.ts:677), opciones del diálogo en [`src/tests/shop.test.tsx:184-186`](src/tests/shop.test.tsx:184-186) |
| `tok_timeout` | Pasarela no responde → **503** | [`src/mocks/handlers.ts:685`](src/mocks/handlers.ts:685), opciones del diálogo en [`src/tests/shop.test.tsx:184-186`](src/tests/shop.test.tsx:184-186) |
| `123456` | Código 2FA válido en modo dev | [`src/mocks/handlers.ts:259`](src/mocks/handlers.ts:259), usado en `src/tests/auth.test.tsx:92` |
| `mock-moderator-token` | Token con rol de moderador | [`src/mocks/handlers.ts:96`](src/mocks/handlers.ts:96), usado en `src/tests/moderation.test.tsx:87` |

El challenge 2FA de prueba es `c-1` con canal `EMAIL` y expiración de 300 s
([`src/mocks/handlers.ts:250-252`](src/mocks/handlers.ts:250-252)); el login dev lo
guarda en `sessionStorage` (`src/tests/auth.test.tsx:73-75`).

### 4.6 Arquitectura de pruebas

```mermaid
graph TD
    subgraph PRUEBAS["Archivos de prueba (src/tests)"]
        T_API["api.test.ts"]
        T_AUTH["auth.test.tsx"]
        T_COMP["components.test.tsx"]
        T_LOBBY["lobby.test.tsx"]
        T_MOD["moderation.test.tsx"]
        T_PROG["progress.test.tsx"]
        T_REP["report.test.tsx"]
        T_SHOP["shop.test.tsx"]
    end

    subgraph UI["Código bajo prueba"]
        PAGES["Páginas (Login, TwoFactor, Lobby,<br/>Profile, Matches, MatchDetail,<br/>Shop, Inventory, Moderation*)"]
        COMPONENTS["Componentes (PurchaseDialog,<br/>ReportDialog, XpBar, Pagination,<br/>AppLayout, LobbyStore)"]
        AUTH["Auth (AuthProvider,<br/>RequireAuth, RequireRole)"]
        HTTP["Capa API (createHttp,<br/>createXxxApi)"]
    end

    subgraph MSW["MSW (src/mocks)"]
        SERVER["server.ts<br/>setupServer(...handlers)"]
        HANDLERS["handlers.ts<br/>auth · cuentas · matchmaking<br/>progreso · tienda · moderación<br/>+ estado mutable y helpers"]
    end

    subgraph CONTRATO["Contrato compartido"]
        TYPES["src/api/types.ts<br/>tipos de dominio"]
    end

    T_API --> HTTP
    T_AUTH --> AUTH
    T_AUTH --> PAGES
    T_COMP --> COMPONENTS
    T_LOBBY --> PAGES
    T_LOBBY --> HTTP
    T_MOD --> PAGES
    T_MOD --> HTTP
    T_PROG --> PAGES
    T_PROG --> HTTP
    T_REP --> COMPONENTS
    T_REP --> PAGES
    T_SHOP --> PAGES
    T_SHOP --> COMPONENTS
    T_SHOP --> HTTP

    PAGES --> HTTP
    COMPONENTS --> HTTP
    AUTH --> HTTP
    HTTP --> SERVER
    SERVER --> HANDLERS
    HANDLERS -->|"usa los mismos tipos<br/>del contrato (docs/02)"| TYPES
    HTTP -->|"parsea respuestas<br/>con esos tipos"| TYPES
```

Los handlers de MSW **no inventan un contrato paralelo**: se apoyan en los tipos
compartidos de [`src/api/types.ts`](src/api/types.ts:1) (importados en
[`src/mocks/handlers.ts:2-26`](src/mocks/handlers.ts:2-26)), de modo que las respuestas
mockeadas están tipadas igual que las del backend real descrito en
[`docs/02-API-CONTRATO.md`](docs/02-API-CONTRATO.md).

## 5. Archivos de test y cobertura

Los 8 archivos de test cubren las siguientes áreas:

| Archivo | Dominio | Qué verifica (resumen) |
|---|---|---|
| [`src/tests/api.test.ts`](src/tests/api.test.ts) | Capa HTTP (`http.ts`) | Parseo de `application/problem+json` en errores (`ApiError`, 9-42); 401 en ruta protegida → refresh automático + reintento una vez (44-82); **refresh compartido**: 3 llamadas simultáneas → 1 sola llamada a `/auth/refresh` (84-127); error de red → `NetworkError`/`status: 0` (129-146); 403 no cierra la sesión (148-171); 204 devuelve `undefined` (173-190) |
| [`src/tests/auth.test.tsx`](src/tests/auth.test.tsx) | Autenticación | Login dev: correo → challengeId → navegación a `/2fa` (64-77); 2FA con código correcto `123456` inicia sesión y navega al lobby (79-98); código incorrecto → 401 "Código incorrecto" (100-118); sin desafío guardado redirige a `/login` (120-126); `RequireAuth` sin sesión redirige (128-134); logout limpia la sesión (136-157); `restoreSession` con refresh token restaura perfil (166-188); refresh rechazado limpia sesión (190-208); sin refresh token no intenta refresh (210-230) |
| [`src/tests/components.test.tsx`](src/tests/components.test.tsx) | Componentes | `XpBar`: cálculo de XP (100·nivel²), progreso y render (9-27); `AppLayout`: navegación solo con sesión, nombre del jugador y enlace de Moderación visible solo con rol `MODERATOR` (29-113); `Pagination`: no renderiza con una sola página, controles, botones deshabilitados en primera/última página (115-138) |
| [`src/tests/lobby.test.tsx`](src/tests/lobby.test.tsx) | Lobby (matchmaking) | Máquina de estados `LobbyStore` con reloj falso: SEARCHING → MATCHED al sondear (142-158); sondeo cada 1,5 s mientras WAITING (160-172); cancelar → DELETE y CANCELLED (174-193); **cancelar con 409** → MATCHED (195-215); EXPIRED (217-233); 3 errores de red → aviso "conexión inestable" y sondeo cada 3 s (235-254); recuperación de conexión (256-278); reset a IDLE y dispose (280-300); startSearch con error 409 (302-319); **banner RF_10**: partida en curso (323-339) y 404 sin banner (341-357); página con temporizadores falsos: IDLE → SEARCHING → MATCHED con datos de conexión y portapapeles (360-496); latencia: mediana de `/actuator/health` (498-517) |
| [`src/tests/moderation.test.tsx`](src/tests/moderation.test.tsx) | Moderación | Cola con filtro por estado (90-105); estado vacío (107-121); **403** "No tienes permiso..." si el token no es de moderador (123-131); sanción prellenada con `suggestedSanction` (140-158); evidencia del reporte (160-187); confirmación antes de sancionar y aplicación (189-215); **mapeo de 409** "El reporte ya fue resuelto." (217-243); descarte tras confirmar (245-271); `RequireRole` oculta el panel a no-moderadores (274-329) |
| [`src/tests/progress.test.tsx`](src/tests/progress.test.tsx) | Progreso | Perfil: rating, nivel, XP y estadísticas (98-112); historial paginado con salto a página 2 (114-143); filtro por modo con 1 sola llamada y vuelta a página 0 (145-174); estado vacío (176-187); detalle de partida con nombres resueltos en **una sola llamada** `accounts/public` (189-220); 403 → "No participaste en esta partida." (222-250) |
| [`src/tests/report.test.tsx`](src/tests/report.test.tsx) | Reporte de jugador | Envío con éxito (201) y cierre del diálogo (62-84); selección de categoría (86-101); botón deshabilitado con motivo vacío (103-106); mapeo de errores `mapReportError`: 422 auto-reporte (108-116), 422 no-compartieron-partida (118-126), 409 duplicado (128-136), 429 límite (138-146); error 409 mostrado en el diálogo (148-181); reporte desde el detalle de partida con toast de éxito (228-265); error 422 "no compartieron partida" en el diálogo (267-299) |
| [`src/tests/shop.test.tsx`](src/tests/shop.test.tsx) | Tienda | Mapeo de errores `mapPurchaseError`: 402 (60-68), 409 (70-78), 422 por nivel (80-90), 503 (92-100); claves de idempotencia distintas y formato UUID v4 (102-107); **reutiliza la misma `Idempotency-Key` en reintentos** (115-150); error mapeado y reintento (152-179); **tokens de prueba `tok_ok`/`tok_declined`/`tok_timeout` en el selector** (181-186); catálogo con filtro por tipo, insignia "Poseído" e ítems por nivel (194-210); compra con éxito 201 + toast (212-225); **idempotencia**: misma clave → mismo `purchaseId` (227-242); inventario y equipar (249-266); inventario vacío (268-273) |

## 6. Cómo ejecutar las pruebas

Los scripts están en [`package.json:10-12`](package.json:10-12):

| Comando | Equivale a | Línea | Uso |
|---|---|---|---|
| `npm test` | `vitest run` | [`package.json:10`](package.json:10) | Ejecuta todas las pruebas una vez (modo CI) |
| `npm run test:watch` | `vitest` | [`package.json:11`](package.json:11) | Modo watch: re-ejecuta al guardar cambios |
| `npm run test:coverage` | `vitest run --coverage` | [`package.json:12`](package.json:12) | Ejecuta pruebas y genera el reporte de cobertura |

En **CI**, el job `ci` ejecuta `npm test` como paso "Pruebas"
([`.github/workflows/ci.yml:34-35`](.github/workflows/ci.yml:34-35)), antes del build
(`npm run build`, `.github/workflows/ci.yml:37-38`). El workflow se dispara en PR y push a
`main` (`.github/workflows/ci.yml:8-12`); la documentación completa del pipeline está en
[`docs/06-CI-CD.md`](docs/06-CI-CD.md).

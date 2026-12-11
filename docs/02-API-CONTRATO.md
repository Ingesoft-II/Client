# Contrato de API — Killer Protocol (Cliente Web)

---

## 1. Introducción y alcance

Este documento es la **referencia de endpoints del contrato API** del cliente web
"Killer Protocol — Launcher" (repositorio React 18 + TypeScript + Vite). Documenta
**todos** los endpoints que consume el cliente: método HTTP, ruta, cuerpo, respuestas
de error mapeadas y tipos de respuesta. Está dirigido a desarrolladores del equipo y
mantenedores que necesiten saber qué llama el cliente al backend **sin leer el código
fuente**.

El contrato **no está vendorizado**: se deriva directamente del código de los módulos
`src/api/` (`http.ts`, `types.ts`, `auth.ts`, `accounts.ts`, `matchmaking.ts`,
`progress.ts`, `shop.ts`, `moderation.ts`, `health.ts`). El README remite a
`contracts/01-CONTRATOS-COMUNES.md` (línea 133), un archivo que **no existe** en el
repositorio; este documento lo sustituye como referencia viva de contrato.

Para el transporte, manejo de tokens y arquitectura general del cliente, ver el
documento de arquitectura; los flujos de negocio están en el documento de flujos.

## 2. Convenciones generales

### 2.1 Base URL y prefijo

- La URL base por defecto es `http://localhost:8080` (`src/api/http.ts:56`), configurable
  mediante `baseUrl`.
- Todos los endpoints de negocio llevan el prefijo **`/api/v1`** (`src/api/http.ts:57`,
  también declarado como constante `API` en cada módulo, p. ej. `src/api/auth.ts:11`).
- **Excepción**: `/actuator/health` **no** lleva el prefijo `/api/v1` (ruta absoluta,
  `src/api/health.ts:3`).

### 2.2 Autenticación

- Header `Authorization: Bearer <accessToken>` (`src/api/http.ts:142`).
- El token se adjunta automáticamente en todas las peticiones autenticadas
  (`auth: true` por defecto, `src/api/http.ts:136`).
- Ante una respuesta **401**, el cliente realiza un **refresh automático** del token
  (`src/api/http.ts:159-176`) y reintenta la petición original una sola vez.
- El refresh está **deduplicado**: si hay varias peticiones en paralelo que fallan con
  401, todas comparten la misma promesa de refresh (`refreshPromise`,
  `src/api/http.ts:69` y `src/api/http.ts:81-106`).
- El refresh se contrae en `${API_PREFIX}/auth/refresh` por defecto
  (`src/api/http.ts:65`), es decir `POST /api/v1/auth/refresh`.
- Si el refresh falla, se limpian los tokens y se invoca `onSessionExpired`
  (`src/api/http.ts:161-165`), cerrando la sesión del usuario.

### 2.3 Manejo de errores

- Las respuestas de error siguen el formato **RFC 7807** con content-type
  `application/problem+json` (`src/api/http.ts:112`), representadas por
  `ProblemDetails` (`src/api/types.ts:1-9`).
- El cliente parsea el cuerpo del error (aunque el content-type no sea exactamente
  `application/problem+json`, intenta parsear el texto como JSON, `src/api/http.ts:114-121`)
  y lo mapea a `ApiError` con los campos `status`, `title`, `detail`, `type` y
  `errors` (`src/api/http.ts:11-27`).
- Un fallo de red (fetch que lanza) se mapea a `NetworkError` con `status: 0`
  (`src/api/http.ts:29-39`).
- Las respuestas exitosas con **204** se devuelven como `undefined`
  (`src/api/http.ts:157`).

### 2.4 Paginación

- Las colecciones paginadas se modelan con `PaginatedResponse<T>`
  (`src/api/types.ts:287-292`): `items`, `page`, `size`, `total`.
- Parámetros de consulta: `page` (base 0) y `size` (por defecto **20** en todos los
  módulos, p. ej. `src/api/progress.ts:26-27`, `src/api/shop.ts:21`,
  `src/api/moderation.ts:24`).

### 2.5 Idempotencia en compras

- `POST /api/v1/shop/purchases` exige el header **`Idempotency-Key`**
  (`src/api/shop.ts:35`). El cliente genera un UUID v4 por diálogo de compra
  (`generateIdempotencyKey`, `src/components/PurchaseDialog.tsx:16-22`).

## 3. Tipos comunes (`src/api/types.ts`)

| Tipo | Archivo:línea | Descripción | Campos principales |
|---|---|---|---|
| `ProblemDetails` | `src/api/types.ts:1` | Error RFC 7807 | `type`, `title`, `status`, `detail`, `instance?`, `traceId?`, `errors?: ValidationIssue[]` |
| `ValidationIssue` | `src/api/types.ts:11` | Error de validación por campo | `field`, `message` |
| `GoogleAuthRequest` | `src/api/types.ts:16` | Petición de login Google | `idToken` |
| `GoogleAuthResponse` | `src/api/types.ts:20` | Respuesta de login Google (retos 2FA) | `challengeId`, `channel: 'EMAIL'`, `expiresInSec` |
| `TwoFactorVerifyRequest` | `src/api/types.ts:26` | Verificación de código 2FA | `challengeId`, `code` |
| `RefreshRequest` | `src/api/types.ts:31` | Petición de refresh | `refreshToken` |
| `LogoutRequest` | `src/api/types.ts:35` | Petición de logout | `refreshToken` |
| `PlayerInfo` | `src/api/types.ts:39` | Identidad del jugador | `playerId`, `displayName`, `roles: PlayerRole[]` |
| `PlayerRole` | `src/api/types.ts:45` | Rol del jugador | `'PLAYER' \| 'MODERATOR'` |
| `AccountStatus` | `src/api/types.ts:47` | Estado de cuenta | `status: 'ACTIVE' \| 'SUSPENDED' \| 'BANNED'` |
| `AuthResponse` | `src/api/types.ts:51` | Par de tokens emitido tras autenticación | `accessToken`, `refreshToken`, `expiresInSec`, `player: PlayerInfo` |
| `AccountMe` | `src/api/types.ts:58` | Perfil de la cuenta autenticada | `playerId`, `email`, `displayName`, `roles`, `status`, `createdAt` |
| `UpdateDisplayNameRequest` | `src/api/types.ts:67` | Actualización de nombre visible | `displayName` |
| `PublicPlayer` | `src/api/types.ts:71` | Jugador público (búsqueda) | `playerId`, `displayName` |
| `GameMode` | `src/api/types.ts:76` | Modo de juego | `'RANKED' \| 'ARCADE'` |
| `TicketState` | `src/api/types.ts:77` | Estado de ticket de matchmaking | `'WAITING' \| 'MATCHED' \| 'CANCELLED' \| 'EXPIRED'` |
| `Region` | `src/api/types.ts:78` | Región de servidor | `'sa-east' \| 'na-east' \| 'eu-west'` |
| `CreateTicketRequest` | `src/api/types.ts:80` | Creación de ticket de matchmaking | `members: string[]`, `mode: GameMode`, `region: Region`, `latencyMs: number` |
| `ServerInfo` | `src/api/types.ts:87` | Datos del servidor de partida | `host`, `port`, `token` |
| `TicketResponse` | `src/api/types.ts:93` | Ticket de matchmaking | `ticketId`, `state: TicketState`, `mode`, `region`, `createdAt`, `partidaId: string \| null`, `server: ServerInfo \| null` |
| `ActiveMatchResponse` | `src/api/types.ts:103` | Partida activa del jugador | `partidaId`, `mode`, `map`, `region`, `server: ServerInfo`, `teamA: MatchPlayer[]`, `teamB: MatchPlayer[]` |
| `MatchPlayer` | `src/api/types.ts:113` | Jugador dentro de una partida | `playerId`, `kills`, `deaths`, `assists`, `score`, `ratingDelta?: number \| null` |
| `PlayerProgress` | `src/api/types.ts:122` | Progreso propio (con XP) | `playerId`, `rating`, `level`, `xp`, `stats: PlayerStats` |
| `PublicPlayerProgress` | `src/api/types.ts:130` | Progreso público (sin XP) | `playerId`, `rating`, `level`, `stats: PlayerStats` |
| `PlayerStats` | `src/api/types.ts:137` | Estadísticas agregadas | `matches`, `wins`, `losses`, `kills`, `deaths`, `assists`, `winRate`, `kd` |
| `MatchSummary` | `src/api/types.ts:148` | Resumen de partida (listado) | `partidaId`, `mode`, `map`, `playedAt`, `durationSec`, `result: 'WIN' \| 'LOSS'`, `team: 'A' \| 'B'`, `kills`, `deaths`, `assists`, `score`, `ratingBefore: number \| null`, `ratingAfter: number \| null`, `ratingDelta: number \| null` |
| `MatchDetail` | `src/api/types.ts:165` | Detalle completo de partida | `partidaId`, `mode`, `map`, `region`, `startedAt`, `endedAt`, `winner: 'A' \| 'B'`, `teamA: MatchPlayer[]`, `teamB: MatchPlayer[]` |
| `ItemType` | `src/api/types.ts:177` | Tipo de artículo | `'SKIN' \| 'EMOTE' \| 'BATTLE_PASS'` |
| `ItemRarity` | `src/api/types.ts:178` | Rareza de artículo | `'COMMON' \| 'RARE' \| 'EPIC' \| 'LEGENDARY'` |
| `PurchaseSource` | `src/api/types.ts:179` | Origen de posesión de artículo | `'PURCHASE' \| 'UNLOCK' \| 'DEFAULT'` |
| `CatalogItem` | `src/api/types.ts:181` | Artículo del catálogo | `itemId`, `name`, `type: ItemType`, `rarity: ItemRarity`, `priceCents: number`, `currency: string`, `unlockLevel: number \| null`, `previewUrl: string \| null`, `owned: boolean` |
| `InventoryItem` | `src/api/types.ts:193` | Artículo en inventario | `itemId`, `name`, `type`, `rarity`, `acquiredAt`, `source: PurchaseSource`, `equipped: boolean` |
| `PurchaseRequest` | `src/api/types.ts:203` | Petición de compra | `itemId`, `paymentMethodToken` |
| `PurchaseResponse` | `src/api/types.ts:208` | Respuesta de compra | `purchaseId`, `status: 'COMPLETED' \| 'PENDING' \| 'FAILED'`, `itemId` |
| `EquipRequest` | `src/api/types.ts:214` | Petición de equipar | `itemId` |
| `ReportCategory` | `src/api/types.ts:218` | Categoría de reporte | `'CHEAT' \| 'ABUSIVE_CHAT' \| 'GRIEFING' \| 'OTHER'` |
| `ReportStatus` | `src/api/types.ts:219` | Estado de reporte | `'OPEN' \| 'RESOLVED' \| 'DISMISSED'` |
| `SanctionType` | `src/api/types.ts:220` | Tipo de sanción | `'WARNING' \| 'SUSPENSION' \| 'BAN'` |
| `CreateReportRequest` | `src/api/types.ts:222` | Creación de reporte | `reportedPlayerId`, `partidaId`, `category: ReportCategory`, `reason` |
| `CreateReportResponse` | `src/api/types.ts:229` | Respuesta al crear reporte | `reportId`, `status: ReportStatus` |
| `AntiCheatAlert` | `src/api/types.ts:234` | Alerta de anti-cheat | `alertId`, `type`, `confidence: number`, `detectedAt` |
| `ReportEvidence` | `src/api/types.ts:241` | Evidencia de un reporte | `antiCheatAlerts: AntiCheatAlert[]`, `otherReportsCount: number`, `replayUrl: string \| null` |
| `ReportDetail` | `src/api/types.ts:247` | Reporte completo | `reportId`, `reportedPlayerId`, `reporterPlayerId`, `partidaId`, `category`, `reason`, `status`, `createdAt`, `evidence: ReportEvidence`, `history: PreviousSanction[]`, `suggestedSanction: SuggestedSanction \| null` |
| `PreviousSanction` | `src/api/types.ts:261` | Sanción previa del reportado | `sanctionId`, `type: SanctionType`, `reason`, `appliedAt` |
| `SuggestedSanction` | `src/api/types.ts:268` | Sanción sugerida | `type: SanctionType`, `durationHours: number \| null` |
| `ApplySanctionRequest` | `src/api/types.ts:273` | Aplicación de sanción | `type: SanctionType`, `durationHours: number \| null`, `reason` |
| `ApplySanctionResponse` | `src/api/types.ts:279` | Respuesta al sancionar | `sanctionId` |
| `DismissReportRequest` | `src/api/types.ts:283` | Descarte de reporte | `reason` |
| `PaginatedResponse<T>` | `src/api/types.ts:287` | Contenedor de paginación | `items: T[]`, `page: number`, `size: number`, `total: number` |

> Nota: en los módulos además se definen tipos locales, p. ej. `ApiError` /
> `NetworkError` en `src/api/http.ts:11` y `:29`, `RequestOptions` / `HttpConfig`
> en `src/api/http.ts:41` y `:48`, `PurchaseResult` en `src/api/shop.ts:14-17`, y
> `LatencyMeasurer` en `src/api/health.ts:7-9`.

## 4. Endpoints por dominio

Convenciones de las tablas:

- **Autenticación**: "Sí" = requiere `Authorization: Bearer` (comportamiento por
  defecto del cliente); "No" = petición con `auth: false`.
- **Cuerpo**: se indica solo cuando la petición lleva cuerpo JSON.
- **Errores**: los códigos mapeados explícitamente en el cliente (código fuente
  citado); el resto de errores se propagan como `ApiError` genérico.
- Los tipos citados provienen de `src/api/types.ts` (sección 3).

### 4.1 Auth (`src/api/auth.ts`)

| Método | Ruta | Autenticación | Cuerpo | Respuesta | Errores manejados por el cliente |
|---|---|---|---|---|---|
| POST | `/api/v1/auth/google` | No | `GoogleAuthRequest` | `GoogleAuthResponse` | — |
| POST | `/api/v1/auth/2fa/verify` | No | `TwoFactorVerifyRequest` | `AuthResponse` | 401, 429 (`src/pages/TwoFactor.tsx:79-85`) |
| POST | `/api/v1/auth/refresh` | No | `RefreshRequest` | `AuthResponse` | — |
| POST | `/api/v1/auth/logout` | Sí | `LogoutRequest` | `void` (204) | — |

**Detalles**

- `POST /api/v1/auth/google` (`src/api/auth.ts:15-21`): inicia el login con el
  `idToken` de Google. Devuelve `GoogleAuthResponse` con `challengeId`, `channel: 'EMAIL'`
  y `expiresInSec` (`src/api/types.ts:20-24`), es decir, un reto 2FA por correo
  electrónico.
- `POST /api/v1/auth/2fa/verify` (`src/api/auth.ts:23-29`): verifica el código de 6
  dígitos del reto. La página lo invoca en `handleVerify`
  (`src/pages/TwoFactor.tsx:57-89`): **401** → código inválido
  (`src/pages/TwoFactor.tsx:79-80`), **429** → exceso de intentos
  (`src/pages/TwoFactor.tsx:81-82`).
- `POST /api/v1/auth/refresh` (`src/api/auth.ts:31-37`): emite un nuevo par de tokens
  a partir del `refreshToken`. Es la misma ruta que usa el refresh automático del
  cliente (`src/api/http.ts:65`).
- `POST /api/v1/auth/logout` (`src/api/auth.ts:39-44`): invalida la sesión enviando el
  `refreshToken`. Respuesta 204 → `void` (`src/api/http.ts:157`).

### 4.2 Accounts (`src/api/accounts.ts`)

| Método | Ruta | Autenticación | Cuerpo | Respuesta | Errores manejados por el cliente |
|---|---|---|---|---|---|
| GET | `/api/v1/accounts/me` | Sí | — | `AccountMe` | — |
| PATCH | `/api/v1/accounts/me` | Sí | `UpdateDisplayNameRequest` | `AccountMe` | — |
| GET | `/api/v1/accounts/public?ids=` | Sí | — | `PublicPlayer[]` | — |

**Detalles**

- `GET /api/v1/accounts/me` (`src/api/accounts.ts:8-10`): perfil de la cuenta
  autenticada (`AccountMe`: `playerId`, `email`, `displayName`, `roles`, `status`,
  `createdAt`).
- `PATCH /api/v1/accounts/me` (`src/api/accounts.ts:12-17`): actualiza el
  `displayName`; el cuerpo es `UpdateDisplayNameRequest` (`src/api/types.ts:67-69`).
- `GET /api/v1/accounts/public?ids=` (`src/api/accounts.ts:19-22`): devuelve los
  jugadores públicos de una lista; los `ids` se unen con comas
  (`ids.join(',')`, `src/api/accounts.ts:20`) y se envían como query string.

### 4.3 Matchmaking (`src/api/matchmaking.ts`)

| Método | Ruta | Autenticación | Cuerpo | Respuesta | Errores manejados por el cliente |
|---|---|---|---|---|---|
| POST | `/api/v1/matchmaking/tickets` | Sí | `CreateTicketRequest` | `TicketResponse` | — |
| GET | `/api/v1/matchmaking/tickets/{ticketId}` | Sí | — | `TicketResponse` | — |
| DELETE | `/api/v1/matchmaking/tickets/{ticketId}` | Sí | — | `void` (204) | — |
| GET | `/api/v1/matchmaking/players/me/active-match` | Sí | — | `ActiveMatchResponse` | 404 → `null` en el cliente (`src/api/matchmaking.ts:34-39`) |

**Detalles**

- `POST /api/v1/matchmaking/tickets` (`src/api/matchmaking.ts:12-17`): crea un ticket
  con `members` (ids de jugadores), `mode` (`RANKED` | `ARCADE`), `region`
  (`sa-east` | `na-east` | `eu-west`) y `latencyMs` (`CreateTicketRequest`,
  `src/api/types.ts:80-85`).
- `GET /api/v1/matchmaking/tickets/{ticketId}` (`src/api/matchmaking.ts:19-23`) y
  `DELETE /api/v1/matchmaking/tickets/{ticketId}` (`src/api/matchmaking.ts:25-30`):
  consultan y cancelan el ticket por id (el `ticketId` se codifica con
  `encodeURIComponent`).
- `GET /api/v1/matchmaking/players/me/active-match`
  (`src/api/matchmaking.ts:32-43`): partida activa del jugador. El cliente convierte
  el **404 en `null`** (líneas 37-41), de modo que la ausencia de partida no es un
  error para la UI.

### 4.4 Progress (`src/api/progress.ts`)

| Método | Ruta | Autenticación | Cuerpo | Respuesta | Errores manejados por el cliente |
|---|---|---|---|---|---|
| GET | `/api/v1/progress/me` | Sí | — | `PlayerProgress` | — |
| GET | `/api/v1/progress/players/{playerId}` | Sí | — | `PublicPlayerProgress` | — |
| GET | `/api/v1/progress/me/matches?page=&size=&mode=` | Sí | — | `PaginatedResponse<MatchSummary>` | — |
| GET | `/api/v1/progress/matches/{partidaId}` | Sí | — | `MatchDetail` | — |

**Detalles**

- `GET /api/v1/progress/me` (`src/api/progress.ts:15-17`): progreso propio con
  `rating`, `level`, `xp` y `stats` (`PlayerProgress`, `src/api/types.ts:122-128`).
- `GET /api/v1/progress/players/{playerId}` (`src/api/progress.ts:19-23`): progreso
  público de otro jugador (`PublicPlayerProgress`, sin `xp`,
  `src/api/types.ts:130-135`).
- `GET /api/v1/progress/me/matches?page=&size=&mode=`
  (`src/api/progress.ts:25-35`): historial paginado; el filtro opcional `mode`
  (`RANKED` | `ARCADE`) solo se añade si se pasa (`src/api/progress.ts:31`).
- `GET /api/v1/progress/matches/{partidaId}` (`src/api/progress.ts:37-41`): detalle
  completo de una partida (`MatchDetail`, `src/api/types.ts:165-175`).

### 4.5 Shop (`src/api/shop.ts`)

| Método | Ruta | Autenticación | Cuerpo | Respuesta | Errores manejados por el cliente |
|---|---|---|---|---|---|
| GET | `/api/v1/shop/catalog?page=&size=&type=` | Sí | — | `PaginatedResponse<CatalogItem>` | — |
| GET | `/api/v1/shop/inventory` | Sí | — | `InventoryItem[]` | — |
| POST | `/api/v1/shop/purchases` | Sí | `PurchaseRequest` + header `Idempotency-Key` | `PurchaseResponse` | 402, 409, 422, 503 (`src/components/PurchaseDialog.tsx:24-40`) |
| GET | `/api/v1/shop/purchases?page=&size=` | Sí | — | `PaginatedResponse<PurchaseResponse>` | — |
| PUT | `/api/v1/shop/inventory/equipped` | Sí | `EquipRequest` | `void` (204) | — |

**Detalles**

- `GET /api/v1/shop/catalog?page=&size=&type=` (`src/api/shop.ts:21-25`): catálogo
  paginado con filtro opcional `type` (`SKIN` | `EMOTE` | `BATTLE_PASS`,
  `src/api/shop.ts:23`). Cada `CatalogItem` incluye `priceCents`, `currency`,
  `unlockLevel`, `previewUrl` y `owned` (`src/api/types.ts:181-191`).
- `GET /api/v1/shop/inventory` (`src/api/shop.ts:27-29`): inventario del jugador con
  `equipped` y `source` (`PurchaseSource`, `src/api/types.ts:193-201`).
- `POST /api/v1/shop/purchases` (`src/api/shop.ts:31-37`): compra con header
  **`Idempotency-Key`** (línea 35). El cuerpo es `PurchaseRequest`
  (`itemId` + `paymentMethodToken`, `src/api/types.ts:203-206`). Errores mapeados en
  `mapPurchaseError` (`src/components/PurchaseDialog.tsx:24-40`):
  - **402** → pago rechazado (`es.shop.purchaseFailed`, línea 28)
  - **409** → el jugador ya posee el artículo (`es.shop.alreadyOwned`, línea 30)
  - **422** → nivel insuficiente (el mensaje incluye el `unlockLevel` del artículo,
    línea 32)
  - **503** → pasarela de pago no disponible (`es.shop.gatewayUnavailable`, línea 34)

  Para desarrollo, el diálogo ofrece tokens de prueba `tok_ok`, `tok_declined` y
  `tok_timeout` (`PAYMENT_TOKENS`, `src/components/PurchaseDialog.tsx:7`).
- `GET /api/v1/shop/purchases?page=&size=` (`src/api/shop.ts:39-44`): historial de
  compras paginado.
- `PUT /api/v1/shop/inventory/equipped` (`src/api/shop.ts:46-51`): equipar un
  artículo; cuerpo `EquipRequest` (`itemId`, `src/api/types.ts:214-216`), respuesta
  204.

### 4.6 Moderation (`src/api/moderation.ts`)

| Método | Ruta | Autenticación | Cuerpo | Respuesta | Errores manejados por el cliente |
|---|---|---|---|---|---|
| POST | `/api/v1/moderation/reports` | Sí | `CreateReportRequest` | `CreateReportResponse` | 422, 409, 429 (`src/components/ReportDialog.tsx:25-47`) |
| GET | `/api/v1/moderation/reports/mine?page=&size=` | Sí | — | `PaginatedResponse<ReportDetail>` | — |
| GET | `/api/v1/moderation/reports?page=&size=&status=&reportedPlayerId=` | Sí | — | `PaginatedResponse<ReportDetail>` | — |
| GET | `/api/v1/moderation/reports/{reportId}` | Sí | — | `ReportDetail` | — |
| POST | `/api/v1/moderation/reports/{reportId}/sanction` | Sí | `ApplySanctionRequest` | `ApplySanctionResponse` | 409 (`src/pages/ModerationDetail.tsx:81`) |
| POST | `/api/v1/moderation/reports/{reportId}/dismiss` | Sí | `DismissReportRequest` | `void` (204) | 409 (`src/pages/ModerationDetail.tsx:102`) |

**Detalles**

- `POST /api/v1/moderation/reports` (`src/api/moderation.ts:17-22`): crea un reporte
  con `reportedPlayerId`, `partidaId`, `category` y `reason`
  (`CreateReportRequest`, `src/api/types.ts:222-227`). Errores mapeados en
  `mapReportError` (`src/components/ReportDialog.tsx:25-47`):
  - **422** → auto-reporte (el jugador se reporta a sí mismo, línea 30-31) o el
    reportado no compartió partida (líneas 33-36)
  - **409** → reporte duplicado (`es.report.errorDuplicate`, línea 39)
  - **429** → límite de reportes excedido (`es.report.errorLimit`, línea 41)

  El diálogo limita la razón a 500 caracteres
  (`MAX_REASON_LENGTH`, `src/components/ReportDialog.tsx:23`).
- `GET /api/v1/moderation/reports/mine?page=&size=`
  (`src/api/moderation.ts:24-29`): reportes creados por el usuario autenticado.
- `GET /api/v1/moderation/reports?page=&size=&status=&reportedPlayerId=`
  (`src/api/moderation.ts:31-43`): cola de moderación con filtros opcionales
  `status` (`ReportStatus`) y `reportedPlayerId`.
- `GET /api/v1/moderation/reports/{reportId}` (`src/api/moderation.ts:45-49`):
  detalle del reporte con evidencia, historial y sanción sugerida
  (`ReportDetail`, `src/api/types.ts:247-259`).
- `POST /api/v1/moderation/reports/{reportId}/sanction`
  (`src/api/moderation.ts:51-59`): aplica sanción (`type`, `durationHours`, `reason`,
  `ApplySanctionRequest`, `src/api/types.ts:273-277`). **409** si el reporte ya fue
  resuelto o descartado (`src/pages/ModerationDetail.tsx:81-82`).
- `POST /api/v1/moderation/reports/{reportId}/dismiss`
  (`src/api/moderation.ts:61-66`): descarta el reporte con `reason`
  (`DismissReportRequest`, `src/api/types.ts:283-285`); **409** si ya fue resuelto
  (`src/pages/ModerationDetail.tsx:102-103`).

### 4.7 Health / latencia (`src/api/health.ts`)

| Método | Ruta | Autenticación | Cuerpo | Respuesta | Errores manejados por el cliente |
|---|---|---|---|---|---|
| GET | `/actuator/health` | No | — | 200 OK (cuerpo no consumido) | — |

**Detalles**

- `HEALTH_PATH = '/actuator/health'` (`src/api/health.ts:3`): ruta **absoluta**, sin
  el prefijo `/api/v1`, sobre la base URL del API Gateway.
- El cliente no consume el cuerpo de la respuesta: solo verifica que el status sea OK
  y mide el tiempo de ida y vuelta (`src/api/health.ts:28-30`).
- La latencia se mide con la **mediana de 3 muestras** en paralelo
  (`LATENCY_SAMPLES = 3`, `src/api/health.ts:4`;
  `measureLatencyMs`, `src/api/health.ts:38-46`). Si una muestra falla se descarta
  (`null`) y si todas fallan se usa el valor por defecto `DEFAULT_LATENCY_MS = 50`
  (`src/api/health.ts:5, 46`).

## 5. Diagrama de secuencia: refresh de token en 401

Cuando una petición autenticada recibe **401**, el cliente (`src/api/http.ts:159-176`)
ejecuta el siguiente flujo:

```mermaid
sequenceDiagram
    autonumber
    participant C as Cliente web
    participant H as createHttp (request)
    participant R as refresh()
    participant A as API (backend)

    C->>H: request(path, auth=true) con accessToken vigente
    H->>A: GET/POST con Authorization: Bearer accessToken
    A-->>H: 401 Unauthorized
    Note over H: auth=true y status 401<br/>(src/api/http.ts:159)
    H->>R: refresh() (deduplicado vía refreshPromise)
    Note over R: Si refreshPromise ya existe,<br/>se reutiliza (src/api/http.ts:81-82)
    R->>A: POST /api/v1/auth/refresh { refreshToken }
    alt Refresh exitoso
        A-->>R: 200 { accessToken }
        R-->>H: nuevo accessToken
        H->>A: reintento de la petición original con el nuevo token
        alt Reintento exitoso
            A-->>H: 2xx (datos)
            H-->>C: resuelve con los datos
        else Reintento 401 otra vez
            A-->>H: 401
            H->>H: tokens.clear() + onSessionExpired()
            H-->>C: lanza ApiError (401)
        end
    else Refresh fallido (sin refreshToken, red o error)
        A-->>R: error / null
        R-->>H: null
        H->>H: tokens.clear() + onSessionExpired()
        H-->>C: lanza ApiError (401 original)
    end
```

Puntos clave:

- El refresh ocurre **solo una vez** por petición: si el reintento vuelve a dar 401,
  se aborta la sesión (`src/api/http.ts:171-175`).
- `onSessionExpired` se define al construir el cliente HTTP
  (`src/api/http.ts:51`) y limpia los tokens (`tokens.clear`,
  `src/api/http.ts:76-78`), cerrando la sesión del usuario.
- Las peticiones con `auth: false` (login, 2FA, refresh) **no** pasan por este flujo.

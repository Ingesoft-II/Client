# Flujos — Killer Protocol (Cliente Web)

---

## 1. Mapa de rutas y pantallas

Todas las rutas viven dentro de `<AppLayout>` (fuente: [`src/routes.tsx`](src/routes.tsx:32)).

| Ruta | Página | Guarda | Descripción |
|---|---|---|---|
| `/login` | [`Login`](src/pages/Login.tsx) | Pública | Inicio de sesión con Google o modo desarrollo por correo |
| `/2fa` | [`TwoFactor`](src/pages/TwoFactor.tsx) | Pública | Verificación del código de 6 dígitos |
| `/lobby` | [`Lobby`](src/pages/Lobby.tsx) | `RequireAuth` | Buscar/cancelar partidas; banner de partida activa (RF_10) |
| `/profile` | [`Profile`](src/pages/Profile.tsx) | `RequireAuth` | Progreso propio (nivel, XP, estadísticas) |
| `/matches` | [`Matches`](src/pages/Matches.tsx) | `RequireAuth` | Historial de partidas paginado con filtro `mode` |
| `/matches/:partidaId` | [`MatchDetail`](src/pages/MatchDetail.tsx) | `RequireAuth` | Detalle de partida con equipos y reporte de jugadores |
| `/shop` | [`Shop`](src/pages/Shop.tsx) | `RequireAuth` | Catálogo de la tienda con filtro por tipo y compra |
| `/inventory` | [`Inventory`](src/pages/Inventory.tsx) | `RequireAuth` | Inventario personal; equipar artículos |
| `/moderation` | [`ModerationQueue`](src/pages/ModerationQueue.tsx) | `RequireAuth` + `RequireRole MODERATOR` | Cola de reportes con filtro por estado |
| `/moderation/reports/:reportId` | [`ModerationDetail`](src/pages/ModerationDetail.tsx) | `RequireAuth` + `RequireRole MODERATOR` | Detalle del reporte; sancionar o descartar |
| `/` | `Navigate → /lobby` | — | Redirección inicial ([`src/routes.tsx:124`](src/routes.tsx:124)) |
| `/403` | [`NotFound`](src/pages/NotFound.tsx) | Pública | Acceso denegado ([`src/routes.tsx:125`](src/routes.tsx:125)) |
| `*` | [`NotFound`](src/pages/NotFound.tsx) | Pública | Ruta no encontrada ([`src/routes.tsx:126`](src/routes.tsx:126)) |

## 2. Flujo de autenticación

El login sigue el flujo **Google Identity Services (o modo dev por correo) → challenge
2FA por código de 6 dígitos → emisión de tokens → sesión restaurable**. El detalle
completo (almacenamiento de tokens, refresh en 401, guardas y roles) está en
[`docs/04-AUTENTICACION.md`](docs/04-AUTENTICACION.md); los endpoints de auth en
[`docs/02-API-CONTRATO.md`](docs/02-API-CONTRATO.md) (sección 4.1).

## 3. Lobby y matchmaking

### 3.1 Máquina de estados

El estado del lobby lo gestiona el store externo [`LobbyStore`](src/components/LobbyStore.ts:69)
con los estados `IDLE | SEARCHING | MATCHED | CANCELLED | EXPIRED`
([`src/components/LobbyStore.ts:4`](src/components/LobbyStore.ts:4)):

| Estado | Significado | UI ([`src/pages/Lobby.tsx`](src/pages/Lobby.tsx)) |
|---|---|---|
| `IDLE` | Sin búsqueda activa; selector de modo (`RANKED`/`ARCADE`) y región (`sa-east`, `na-east`, `eu-west`), latencia medida y botón "Buscar" | [`src/pages/Lobby.tsx:130-171`](src/pages/Lobby.tsx:130) |
| `SEARCHING` | Ticket creado; polling del ticket con temporizador de espera y aviso de conexión inestable | [`src/pages/Lobby.tsx:173-197`](src/pages/Lobby.tsx:173) |
| `MATCHED` | Partida encontrada; datos de servidor (host, puerto, token), botón copiar y equipos | [`src/pages/Lobby.tsx:199-239`](src/pages/Lobby.tsx:199) |
| `CANCELLED` | Búsqueda cancelada (por el usuario o por 409 al cancelar) | [`src/pages/Lobby.tsx:241-252`](src/pages/Lobby.tsx:241) |
| `EXPIRED` | El ticket expiró sin emparejamiento | [`src/pages/Lobby.tsx:241-252`](src/pages/Lobby.tsx:241) |

```mermaid
stateDiagram-v2
    [*] --> IDLE
    IDLE --> SEARCHING: startSearch → POST /matchmaking/tickets<br/>(src/components/LobbyStore.ts:188-218)
    SEARCHING --> SEARCHING: poll del ticket cada 1.5 s<br/>(3 s si conexión inestable)<br/>(src/components/LobbyStore.ts:112-118)
    SEARCHING --> MATCHED: ticket.state === 'MATCHED'<br/>(src/components/LobbyStore.ts:160-164)
    SEARCHING --> CANCELLED: cancelSearch sin emparejamiento<br/>o 409 con ticket CANCELLED<br/>(src/components/LobbyStore.ts:220-265)
    SEARCHING --> EXPIRED: ticket.state === 'EXPIRED'<br/>(src/components/LobbyStore.ts:165-168)
    MATCHED --> IDLE: "Volver" → store.reset()<br/>(src/pages/Lobby.tsx:69-72, 234)
    CANCELLED --> IDLE: "Volver" → store.reset()
    EXPIRED --> IDLE: "Volver" → store.reset()
```

### 3.2 Búsqueda y polling

- `handleSearch` ([`src/pages/Lobby.tsx:56-63`](src/pages/Lobby.tsx:56)) llama a
  `store.startSearch({ mode, region, latencyMs, members: [player.playerId] })`.
- `startSearch` ([`src/components/LobbyStore.ts:188-218`](src/components/LobbyStore.ts:188))
  crea el ticket con `POST /api/v1/matchmaking/tickets` y pasa a `SEARCHING`.
- **Polling** del ticket: **1.5 s** en condiciones normales
  (`DEFAULT_POLL_INTERVAL_MS = 1500`, [`src/components/LobbyStore.ts:48`](src/components/LobbyStore.ts:48))
  y **3 s** si la conexión es inestable
  (`DEFAULT_UNSTABLE_POLL_INTERVAL_MS = 3000`,
  [`src/components/LobbyStore.ts:49`](src/components/LobbyStore.ts:49)). La
  inestabilidad se activa tras **3 errores consecutivos** del polling
  (`DEFAULT_UNSTABLE_THRESHOLD = 3`, [`src/components/LobbyStore.ts:50`](src/components/LobbyStore.ts:50),
  lógica en [`src/components/LobbyStore.ts:143-156`](src/components/LobbyStore.ts:143)) y
  se desactiva al recuperarse; la UI muestra el aviso `es.lobby.connectionUnstable`
  ([`src/pages/Lobby.tsx:180-184`](src/pages/Lobby.tsx:180)).
- El temporizador de espera (`elapsedSec`) avanza cada segundo
  (`DEFAULT_ELAPSED_INTERVAL_MS`, [`src/components/LobbyStore.ts:51`](src/components/LobbyStore.ts:51),
  timer en [`src/components/LobbyStore.ts:106-108`](src/components/LobbyStore.ts:106)).

### 3.3 Latencia

Al montar el lobby se mide la latencia con la **mediana de 3 muestras**
(`measureLatencyMs(createLatencyMeasurer())`,
[`src/pages/Lobby.tsx:49`](src/pages/Lobby.tsx:49); implementación en
[`src/api/health.ts:38-46`](src/api/health.ts:38) contra `/actuator/health`). El valor
se muestra en el panel de búsqueda ([`src/pages/Lobby.tsx:158-162`](src/pages/Lobby.tsx:158))
y se envía en `latencyMs` del `CreateTicketRequest`.

### 3.4 Partida activa (RF_10 — reconexión)

Al montar el lobby se consulta la partida en curso con
`store.checkActiveMatch()` ([`src/pages/Lobby.tsx:46-54`](src/pages/Lobby.tsx:46)),
que llama a `GET /api/v1/matchmaking/players/me/active-match`
([`src/components/LobbyStore.ts:267-276`](src/components/LobbyStore.ts:267)). El
cliente mapea el **404 → `null`** ([`src/api/matchmaking.ts:32-43`](src/api/matchmaking.ts:32)).
Si existe partida, se muestra el **banner de reconexión**
([`src/pages/Lobby.tsx:107-122`](src/pages/Lobby.tsx:107),
`data-testid="active-match-banner"`) con `partidaId`, mapa y servidor, y los equipos
en el estado `MATCHED` ([`src/pages/Lobby.tsx:226-231`](src/pages/Lobby.tsx:226)).

### 3.5 Cancelación con manejo de 409

`cancelSearch` ([`src/components/LobbyStore.ts:220-265`](src/components/LobbyStore.ts:220)):

1. Llama a `DELETE /api/v1/matchmaking/tickets/{ticketId}`.
2. Si recibe **409** (el ticket ya se emparejó), no lo trata como error: vuelve a
   leer el ticket (`getTicket`) para **reconciliar el estado final** — si está
   `MATCHED` pasa a `MATCHED` (líneas 248-251); si está `EXPIRED`/`CANCELLED` pasa al
   estado correspondiente (líneas 253-261); en otro caso cancela (líneas 263-264).
3. Cualquier otro error reanuda el polling (líneas 229-237).

### 3.6 Resultado MATCHED y datos de conexión

En `MATCHED` el lobby muestra los datos del servidor (`host`, `port`, `token`,
[`src/pages/Lobby.tsx:207-217`](src/pages/Lobby.tsx:207)) y un botón **copiar**
(`handleCopyConnection`, [`src/pages/Lobby.tsx:74-84`](src/pages/Lobby.tsx:74)) que
escribe `host:port|token` en el portapapeles con feedback de éxito/error
(líneas 221-222). El estado `MATCHED` también carga los detalles de la partida con
`loadMatchDetails` ([`src/components/LobbyStore.ts:127-135`](src/components/LobbyStore.ts:127)).

## 4. Tienda y compra

### 4.1 Catálogo

El catálogo se consulta con React Query
(`useQuery`, [`src/pages/Shop.tsx:25-28`](src/pages/Shop.tsx:25)) con clave
`['shop', 'catalog', page, type]`, paginación (`PAGE_SIZE = 20`,
[`src/pages/Shop.tsx:11`](src/pages/Shop.tsx:11)) y filtro opcional por `type`
(`SKIN`/`EMOTE`/`BATTLE_PASS`, [`src/pages/Shop.tsx:12`](src/pages/Shop.tsx:12),
selector en [`src/pages/Shop.tsx:67-85`](src/pages/Shop.tsx:67)). El endpoint es
`GET /api/v1/shop/catalog` ([`src/api/shop.ts:21`](src/api/shop.ts:21)).

### 4.2 Compra

`handlePurchase` ([`src/pages/Shop.tsx:30-39`](src/pages/Shop.tsx:30)):

1. El usuario abre el diálogo de compra (`PurchaseDialog`) con el artículo y elige el
   método de pago. El diálogo genera un **`Idempotency-Key`** (UUID v4)
   (`generateIdempotencyKey`, [`src/components/PurchaseDialog.tsx:16-22`](src/components/PurchaseDialog.tsx:16)).
2. `POST /api/v1/shop/purchases` con cuerpo `PurchaseRequest`
   (`itemId` + `paymentMethodToken`) y header **`Idempotency-Key`**
   ([`src/api/shop.ts:31-37`](src/api/shop.ts:31)).
3. Al éxito: invalida las queries `['shop', 'catalog']` y `['shop', 'inventory']`
   ([`src/pages/Shop.tsx:36-37`](src/pages/Shop.tsx:36)) y muestra el toast
   `es.shop.purchaseSuccess` (línea 38).

```mermaid
sequenceDiagram
    autonumber
    actor U as Usuario
    participant S as Shop.tsx
    participant D as PurchaseDialog.tsx
    participant API as API (backend)
    participant QC as React Query (cache)

    U->>S: Elige artículo y pulsa "Comprar"
    S->>D: Abre diálogo (item)
    Note over D: generateIdempotencyKey() UUID v4<br/>(src/components/PurchaseDialog.tsx:16-22)
    U->>D: Elige paymentMethodToken y confirma
    D->>S: onPurchase(itemId, paymentToken, idempotencyKey)
    S->>API: POST /api/v1/shop/purchases<br/>+ header Idempotency-Key<br/>(src/api/shop.ts:31-37)
    alt Compra exitosa
        API-->>S: PurchaseResponse
        S->>QC: invalidateQueries(['shop','catalog'])<br/>+ invalidateQueries(['shop','inventory'])<br/>(src/pages/Shop.tsx:36-37)
        S->>U: toast "purchaseSuccess" (línea 38)
    else Error mapeado
        API-->>S: ApiError 402/409/422/503
        S->>D: mapPurchaseError(err, item)<br/>(src/components/PurchaseDialog.tsx:24-40)
        D->>U: Mensaje: pago rechazado / ya lo posee /<br/>nivel insuficiente / pasarela no disponible
    end
```

### 4.3 Errores mapeados

`mapPurchaseError` ([`src/components/PurchaseDialog.tsx:24-40`](src/components/PurchaseDialog.tsx:24)):

| Código | Significado | Mensaje (`src/i18n/es.ts`) |
|---|---|---|
| 402 | Pago rechazado | `es.shop.purchaseFailed` (línea 28) |
| 409 | El jugador ya posee el artículo | `es.shop.alreadyOwned` (línea 30) |
| 422 | Nivel insuficiente (usa `item.unlockLevel`) | `es.shop.lockedItem` (línea 32) |
| 503 | Pasarela de pago no disponible | `es.shop.gatewayUnavailable` (línea 34) |
| otros | Error genérico | `err.detail` o `es.errors.unknown` (líneas 36-39) |

> **Elementos de prueba**: el diálogo ofrece los tokens de pago de prueba `tok_ok`,
> `tok_declined` y `tok_timeout` (`PAYMENT_TOKENS`,
> [`src/components/PurchaseDialog.tsx:7`](src/components/PurchaseDialog.tsx:7)) solo
> cuando `VITE_DEV_LOGIN` está activo ([`src/components/PurchaseDialog.tsx:43, 81-96`](src/components/PurchaseDialog.tsx:43)).
> Son **artefactos de pruebas**, no comportamiento del backend real.

## 5. Inventario y equipamiento

`handleEquip` ([`src/pages/Inventory.tsx:22-34`](src/pages/Inventory.tsx:22)):

1. `PUT /api/v1/shop/inventory/equipped` con cuerpo `EquipRequest` (`itemId`,
   [`src/api/shop.ts:46-51`](src/api/shop.ts:46)).
2. Invalida la query `['shop', 'inventory']`
   ([`src/pages/Inventory.tsx:26`](src/pages/Inventory.tsx:26)).
3. Toast de éxito `es.inventory.equippedSuccess` (línea 27) o, en error, toast con el
   mensaje del backend (`err.detail`) o `es.errors.unknown` (líneas 28-31).
4. El estado por ítem (`equippingId`, línea 15) deshabilita los botones mientras hay
   un equipamiento en curso ([`src/pages/Inventory.tsx:88-92`](src/pages/Inventory.tsx:88)).

El inventario se consulta con React Query (`queryKey: ['shop', 'inventory']`,
[`src/pages/Inventory.tsx:17-20`](src/pages/Inventory.tsx:17)).

## 6. Historial y detalle de partida

### 6.1 Historial (`/matches`)

[`Matches`](src/pages/Matches.tsx) consulta `GET /api/v1/progress/me/matches` con
`useQuery` (`queryKey: ['progress', 'matches', page, mode]`,
[`src/pages/Matches.tsx:25-28`](src/pages/Matches.tsx:25)), paginación (`PAGE_SIZE =
20`, línea 10) y filtro opcional `mode` (`RANKED`/`ARCADE`, selector en líneas
72-87). La respuesta es `PaginatedResponse<MatchSummary>`
([`src/api/types.ts:287`](src/api/types.ts:287)); el endpoint y el filtro están en
[`src/api/progress.ts:25-35`](src/api/progress.ts:25). Cada fila enlaza al detalle
([`src/pages/Matches.tsx:52`](src/pages/Matches.tsx:52)).

### 6.2 Detalle (`/matches/:partidaId`)

[`MatchDetail`](src/pages/MatchDetail.tsx) carga:

- La partida con `GET /api/v1/progress/matches/{partidaId}` (`queryKey:
  ['progress', 'match', partidaId]`, [`src/pages/MatchDetail.tsx:31-35`](src/pages/MatchDetail.tsx:31)).
- Los nombres públicos de los jugadores con `GET /api/v1/accounts/public?ids=`
  (máximo 20 ids, `MAX_PUBLIC_IDS`, [`src/pages/MatchDetail.tsx:13, 45-49`](src/pages/MatchDetail.tsx:45)),
  resolviendo el nombre con fallback al `playerId` (`getPlayerName`, líneas 51-54).

Muestra mapas, modo, región, ganador, equipos con estadísticas (kills/deaths/assists/
score/ratingDelta) y el botón **Reportar** por jugador (líneas 126-131).

**Error 403 (no participante)**: si la query devuelve 403, se muestra
`es.matches.notParticipant` con un enlace de vuelta a `/matches`
([`src/pages/MatchDetail.tsx:69-79`](src/pages/MatchDetail.tsx:69)).

## 7. Reporte de jugador

### 7.1 Diálogo de reporte

[`ReportDialog`](src/components/ReportDialog.tsx) se abre desde el detalle de partida
(`setReportDialog`, [`src/pages/MatchDetail.tsx:127, 176-184`](src/pages/MatchDetail.tsx:176))
con:

- **Categorías**: `CHEAT`, `ABUSIVE_CHAT`, `GRIEFING`, `OTHER`
  (`CATEGORIES`, [`src/components/ReportDialog.tsx:14`](src/components/ReportDialog.tsx:14)).
- **Razón**: texto libre con máximo **500 caracteres** (`MAX_REASON_LENGTH`,
  [`src/components/ReportDialog.tsx:23`](src/components/ReportDialog.tsx:23)) y
  contador en vivo (líneas 128-130); el botón de enviar se deshabilita si la razón no
  es válida (línea 143).

### 7.2 Envío

`handleReport` ([`src/pages/MatchDetail.tsx:56-59`](src/pages/MatchDetail.tsx:56)):
`POST /api/v1/moderation/reports` con `CreateReportRequest`
(`reportedPlayerId`, `partidaId`, `category`, `reason`,
[`src/api/types.ts:222-227`](src/api/types.ts:222)) y toast de éxito
`es.report.success` (línea 58).

```mermaid
sequenceDiagram
    autonumber
    actor U as Usuario
    participant MD as MatchDetail.tsx
    participant RD as ReportDialog.tsx
    participant API as API (backend)

    U->>MD: Pulsa "Reportar" en un jugador
    MD->>RD: Abre diálogo (partidaId, reportedPlayerId)
    U->>RD: Elige categoría y escribe razón (≤500)
    RD->>RD: Valida razón (MAX_REASON_LENGTH, línea 23)<br/>y arma CreateReportRequest
    RD->>MD: onSubmit(request)
    MD->>API: POST /api/v1/moderation/reports<br/>(src/api/moderation.ts:17-22)
    alt Reporte aceptado
        API-->>MD: CreateReportResponse
        MD->>U: toast es.report.success (src/pages/MatchDetail.tsx:58)
    else 422
        API-->>RD: ApiError 422
        RD->>U: mapReportError → auto-reporte (es.report.errorSelf)<br/>o no compartieron partida (es.report.errorNoMatch)<br/>(src/components/ReportDialog.tsx:28-37)
    else 409
        API-->>RD: ApiError 409
        RD->>U: es.report.errorDuplicate (reporte duplicado,<br/>src/components/ReportDialog.tsx:38-39)
    else 429
        API-->>RD: ApiError 429
        RD->>U: es.report.errorLimit (límite de reportes,<br/>src/components/ReportDialog.tsx:40-41)
    end
```

### 7.3 Errores mapeados

`mapReportError` ([`src/components/ReportDialog.tsx:25-47`](src/components/ReportDialog.tsx:25)):

| Código | Significado | Mensaje (`src/i18n/es.ts`) |
|---|---|---|
| 422 | Auto-reporte (se detecta por `auto-reporte`/`ti mismo`/`yourself` en `type`/`detail`, líneas 29-31) | `es.report.errorSelf` |
| 422 | No compartieron partida (se detecta por `no-compartieron`/`no compartieron`/`partida`, líneas 33-35) | `es.report.errorNoMatch` |
| 409 | Reporte duplicado | `es.report.errorDuplicate` (línea 39) |
| 429 | Límite de reportes excedido | `es.report.errorLimit` (línea 41) |
| otros | Error genérico | `err.detail` o `es.errors.unknown` (líneas 42-44) |

## 8. Moderación (rol MODERATOR)

### 8.1 Cola de reportes

[`ModerationQueue`](src/pages/ModerationQueue.tsx) lista los reportes con
`GET /api/v1/moderation/reports` (`queryKey: ['moderation', 'reports', page, status]`,
[`src/pages/ModerationQueue.tsx:34-37`](src/pages/ModerationQueue.tsx:34)), paginación
`PAGE_SIZE = 20` (línea 10) y filtro por estado `OPEN`/`RESOLVED`/`DISMISSED`
(`STATUSES`, línea 11; selector en líneas 67-86). Cada fila enlaza al detalle
(líneas 116-123). **Error 403 sin acceso**: se muestra `es.moderation.noAccess`
([`src/pages/ModerationQueue.tsx:48-50`](src/pages/ModerationQueue.tsx:48)).

### 8.2 Detalle del reporte

[`ModerationDetail`](src/pages/ModerationDetail.tsx) carga `ReportDetail`
(`queryKey: ['moderation', 'report', reportId]`,
[`src/pages/ModerationDetail.tsx:53-57`](src/pages/ModerationDetail.tsx:53)) y muestra:

- **Evidencia**: alertas de antitrampas (`antiCheatAlerts` con tipo, confianza en %
  y fecha, líneas 188-205), otros reportes (`otherReportsCount`, línea 208) y replay
  (`replayUrl`, líneas 211-214).
- **Historial** de sanciones previas (`PreviousSanction`, líneas 216-230).
- **Sanción sugerida** (`suggestedSanction`, líneas 232-241) que precarga el
  formulario (`initialSanctionType`/`initialDurationHours`, líneas 32-38, 59-64).

Tipos de evidencia y sanciones: `ReportEvidence`, `AntiCheatAlert`, `PreviousSanction`,
`SuggestedSanction` en [`src/api/types.ts:234-271`](src/api/types.ts:234).

### 8.3 Sancionar y descartar

Ambas acciones pasan por un **diálogo de confirmación** (estado `confirmAction`,
[`src/pages/ModerationDetail.tsx:50`](src/pages/ModerationDetail.tsx:50); diálogo en
líneas 316-357). El botón inicial exige razón no vacía
(`requestSanction`/`requestDismiss`, líneas 113-127).

**Sancionar** — `handleSanction`
([`src/pages/ModerationDetail.tsx:67-90`](src/pages/ModerationDetail.tsx:67)):

1. `POST /api/v1/moderation/reports/{reportId}/sanction` con `ApplySanctionRequest`
   (`type`, `durationHours` solo para `SUSPENSION`, `reason`,
   [`src/api/types.ts:273-277`](src/api/types.ts:273)); el formulario restringe la
   duración a 1-720 h (líneas 263-276).
2. Invalida `['moderation']` (línea 78) y navega a `/moderation` (línea 79).
3. **409** → reporte ya resuelto por otro moderador: `es.moderation.alreadyResolved`
   (líneas 81-82).

**Descartar** — `handleDismiss`
([`src/pages/ModerationDetail.tsx:92-111`](src/pages/ModerationDetail.tsx:92)):

1. `POST /api/v1/moderation/reports/{reportId}/dismiss` con `DismissReportRequest`
   (`reason` obligatorio, [`src/api/types.ts:283-285`](src/api/types.ts:283)).
2. Invalida `['moderation']` (línea 99) y navega a `/moderation` (línea 100).
3. **409** → ya resuelto: `es.moderation.alreadyResolved` (líneas 102-103).

```mermaid
flowchart TD
    A["/moderation (cola)<br/>filtro OPEN/RESOLVED/DISMISSED<br/>paginación 20"] -->|"Ver reporte"| B["/moderation/reports/:reportId<br/>(detalle + evidencia)"]
    B --> C{"¿Razón escrita?"}
    C -->|"No"| D["error: sanctionReasonRequired<br/>(src/pages/ModerationDetail.tsx:114-117, 122-126)"]
    C -->|"Sí"| E{"Acción"}
    E -->|"Sancionar"| F["Diálogo de confirmación<br/>(confirmAction='sanction')<br/>(src/pages/ModerationDetail.tsx:316-357)"]
    E -->|"Descartar"| G["Diálogo de confirmación<br/>(confirmAction='dismiss')"]
    F -->|"Cancelar"| B
    G -->|"Cancelar"| B
    F -->|"Confirmar"| H["POST .../sanction<br/>{ type, durationHours?, reason }"]
    G -->|"Confirmar"| I["POST .../dismiss<br/>{ reason }"]
    H -->|"2xx"| J["invalidateQueries(['moderation'])<br/>+ navigate('/moderation')<br/>(src/pages/ModerationDetail.tsx:78-79)"]
    H -->|"409"| K["Ya resuelto:<br/>es.moderation.alreadyResolved<br/>(src/pages/ModerationDetail.tsx:81-82)"]
    I -->|"2xx"| L["invalidateQueries(['moderation'])<br/>+ navigate('/moderation')<br/>(src/pages/ModerationDetail.tsx:99-100)"]
    I -->|"409"| M["Ya resuelto:<br/>es.moderation.alreadyResolved<br/>(src/pages/ModerationDetail.tsx:102-103)"]
    K --> B
    M --> B
```

## 9. Tabla resumen de errores por flujo

| Flujo | Código | Significado | Dónde se mapea |
|---|---|---|---|
| 2FA | 401 | Código incorrecto | [`src/pages/TwoFactor.tsx:79-80`](src/pages/TwoFactor.tsx:79) |
| 2FA | 429 | Demasiados intentos | [`src/pages/TwoFactor.tsx:81-82`](src/pages/TwoFactor.tsx:81) |
| Matchmaking (cancelación) | 409 | Ticket ya emparejado → reconciliar estado | [`src/components/LobbyStore.ts:228-261`](src/components/LobbyStore.ts:228) |
| Matchmaking (active-match) | 404 | Sin partida activa → `null` | [`src/api/matchmaking.ts:37-41`](src/api/matchmaking.ts:37) |
| Compra | 402 | Pago rechazado | [`src/components/PurchaseDialog.tsx:27-28`](src/components/PurchaseDialog.tsx:27) |
| Compra | 409 | Ya posee el artículo | [`src/components/PurchaseDialog.tsx:29-30`](src/components/PurchaseDialog.tsx:29) |
| Compra | 422 | Nivel insuficiente | [`src/components/PurchaseDialog.tsx:31-32`](src/components/PurchaseDialog.tsx:31) |
| Compra | 503 | Pasarela no disponible | [`src/components/PurchaseDialog.tsx:33-34`](src/components/PurchaseDialog.tsx:33) |
| Reporte | 422 | Auto-reporte / no compartieron partida | [`src/components/ReportDialog.tsx:28-37`](src/components/ReportDialog.tsx:28) |
| Reporte | 409 | Reporte duplicado | [`src/components/ReportDialog.tsx:38-39`](src/components/ReportDialog.tsx:38) |
| Reporte | 429 | Límite de reportes excedido | [`src/components/ReportDialog.tsx:40-41`](src/components/ReportDialog.tsx:40) |
| Moderación (cola) | 403 | Sin acceso de moderador | [`src/pages/ModerationQueue.tsx:48-50`](src/pages/ModerationQueue.tsx:48) |
| Moderación (detalle) | 403 | Sin acceso de moderador | [`src/pages/ModerationDetail.tsx:137-143`](src/pages/ModerationDetail.tsx:137) |
| Moderación (sanción) | 409 | Reporte ya resuelto | [`src/pages/ModerationDetail.tsx:81-82`](src/pages/ModerationDetail.tsx:81) |
| Moderación (descarte) | 409 | Reporte ya resuelto | [`src/pages/ModerationDetail.tsx:102-103`](src/pages/ModerationDetail.tsx:102) |
| Detalle de partida | 403 | Jugador no participante | [`src/pages/MatchDetail.tsx:69-79`](src/pages/MatchDetail.tsx:69) |
| Cualquier petición autenticada | 401 | Refresh automático en 401; si falla → `onSessionExpired` | [`src/api/http.ts:159-176`](src/api/http.ts:159) |

## 10. Invalidaciones de caché (React Query)

| Mutación | QueryKey invalidada | Archivo:línea |
|---|---|---|
| Compra (`POST /shop/purchases`) | `['shop', 'catalog']` y `['shop', 'inventory']` | [`src/pages/Shop.tsx:36-37`](src/pages/Shop.tsx:36) |
| Equipar (`PUT /shop/inventory/equipped`) | `['shop', 'inventory']` | [`src/pages/Inventory.tsx:26`](src/pages/Inventory.tsx:26) |
| Sancionar (`POST .../sanction`) | `['moderation']` | [`src/pages/ModerationDetail.tsx:78`](src/pages/ModerationDetail.tsx:78) |
| Descartar (`POST .../dismiss`) | `['moderation']` | [`src/pages/ModerationDetail.tsx:99`](src/pages/ModerationDetail.tsx:99) |

> Las listas de moderación usan claves jerárquicas (`['moderation', 'reports', ...]`,
> `['moderation', 'report', ...]`), por lo que invalidar el prefijo `['moderation']`
> refresca cola y detalle. La invalidación de compras refresca a la vez catálogo e
> inventario porque el artículo pasa a poseerse tras la compra.

---

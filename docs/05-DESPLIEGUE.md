# Despliegue — Killer Protocol (Cliente Web)

---

## 1. Resumen del modelo de despliegue

El cliente se despliega como una **imagen Docker multi-stage**:

1. **Etapa de build** (`node:22-alpine`): compila la app con `npm ci` y `tsc -b &&
   vite build`, generando `dist/` ([`Dockerfile:11-22`](Dockerfile:11)).
2. **Etapa de runtime** (`nginx:alpine`): sirve los estáticos de `dist/` con
   `nginx.conf` en el **puerto 80** ([`Dockerfile:25-29`](Dockerfile:25)).

La **configuración del backend NO se hornea en la build**: se resuelve en **tiempo de
ejecución**. En cada arranque, `docker-entrypoint.sh` lee un archivo de propiedades
montado (`/app/env.properties`) y variables de entorno, y **genera
`runtime-config.js`** con `window.__APP_CONFIG__`
([`docker-entrypoint.sh:84-92`](docker-entrypoint.sh:84)). La app lo consume vía
[`src/config/runtime.ts`](src/config/runtime.ts:44), que da prioridad a
`window.__APP_CONFIG__` sobre `import.meta.env`.

Ventajas del modelo: una misma imagen se sirve en cualquier entorno cambiando solo el
archivo montado y/o las variables de entorno, sin recompilar.

## 2. Imagen Docker (`Dockerfile`)

### Etapa 1 — build (`node:22-alpine`)

| Paso | Detalle | Código |
|---|---|---|
| Imagen base | `node:22-alpine` | [`Dockerfile:11`](Dockerfile:11) |
| Dependencias | `COPY package.json package-lock.json` + `npm ci` | [`Dockerfile:14-15`](Dockerfile:14) |
| Configuración y fuentes | `tsconfig*.json`, `vite.config.ts`, `eslint.config.js`, `index.html`, `public/`, `src/` | [`Dockerfile:17-20`](Dockerfile:17) |
| Build | `npm run build` (= `tsc -b && vite build`) | [`Dockerfile:22`](Dockerfile:22), [`package.json:8`](package.json:8) |

### Etapa 2 — runtime (`nginx:alpine`)

| Paso | Detalle | Código |
|---|---|---|
| Imagen base | `nginx:alpine` | [`Dockerfile:25`](Dockerfile:25) |
| Configuración de nginx | `nginx.conf` → `/etc/nginx/conf.d/default.conf` | [`Dockerfile:27`](Dockerfile:27) |
| Estáticos | `COPY --from=build /app/dist` → `/usr/share/nginx/html` | [`Dockerfile:29`](Dockerfile:29) |
| Entrypoint de configuración | `docker-entrypoint.sh` → `/docker-entrypoint.d/40-client-config.sh` (chmod +x) | [`Dockerfile:31-32`](Dockerfile:31) |
| Puerto | `EXPOSE 80` | [`Dockerfile:34`](Dockerfile:34) |
| Healthcheck | `wget -qO- http://127.0.0.1/healthz` cada 15 s (timeout 3 s, start-period 5 s, 5 reintentos) | [`Dockerfile:36-37`](Dockerfile:36) |
| CMD | `nginx -g "daemon off;"` | [`Dockerfile:39`](Dockerfile:39) |

> El script se copia a `/docker-entrypoint.d/` porque el entrypoint oficial de la
> imagen `nginx` ejecuta todo lo que haya en ese directorio **antes** de lanzar nginx;
> por eso `docker-entrypoint.sh` termina con `exit 0` y el comentario
> "nginx arranca a continuación" ([`docker-entrypoint.sh:96-97`](docker-entrypoint.sh:96)).

**Construcción local** (comentario del propio compose,
[`docker-compose.yml:10-13`](docker-compose.yml:10)):

```bash
docker build -t ghcr.io/ingesoft-ii/client:latest .
docker compose up -d
```

## 3. Configuración en tiempo de ejecución (flujo central)

### 3.1 `docker-entrypoint.sh`

El script de arranque:

1. **Determina el archivo de propiedades**: `ENV_FILE="${CLIENT_ENV_FILE:-/app/env.properties}"`
   ([`docker-entrypoint.sh:7`](docker-entrypoint.sh:7)); el default `/app/env.properties`
   es lo que monta el compose ([`docker-compose.yml:25`](docker-compose.yml:25)).
2. **Resuelve valores** con `resolve_value`, que busca primero en el **entorno** del
   contenedor y luego en el **archivo** ([`docker-entrypoint.sh:36-45`](docker-entrypoint.sh:36)),
   usando `env_value` (línea 14) y `file_value` (línea 19, ignora vacíos y comentarios,
   toma la última coincidencia).
3. **Cadena de resolución de `VITE_API_URL`** (líneas 64-81):
   - `VITE_API_URL` (directa, [`docker-entrypoint.sh:47`](docker-entrypoint.sh:47)).
   - Si falta: **`GATEWAY_PUBLIC_URL`** ([`docker-entrypoint.sh:67-69`](docker-entrypoint.sh:67)).
   - Si falta: se lee `SPRING_PROFILES_ACTIVE`; si vale `compose`, se deriva la URL del
     perfil compose **`http://localhost:8079`** (`DEFAULT_API_URL`,
     [`docker-entrypoint.sh:11, 71-77`](docker-entrypoint.sh:11)).
   - Si aún falta: **aviso** en stderr de que el cliente usará `http://localhost:8080`
     (el `DEFAULT_API_URL` del cliente, [`docker-entrypoint.sh:79-81`](docker-entrypoint.sh:79)),
     que es el último recurso de [`src/config/runtime.ts:13`](src/config/runtime.ts:13).
4. **Alias y modo desarrollo**:
   - `GOOGLE_CLIENT_ID` se acepta como alias de `VITE_GOOGLE_CLIENT_ID`
     ([`docker-entrypoint.sh:48`](docker-entrypoint.sh:48)).
   - Si no hay `VITE_DEV_LOGIN`, `CUENTAS_AUTH_GOOGLE_MODE=dev` equivale a
     `VITE_DEV_LOGIN=true` ([`docker-entrypoint.sh:52-57`](docker-entrypoint.sh:52)).
   - Si nadie fijó el modo dev, se **desactiva** (`false`, seguro por defecto,
     [`docker-entrypoint.sh:60-62`](docker-entrypoint.sh:60)).
5. **Escribe la configuración** en `/usr/share/nginx/html/runtime-config.js`:
   `window.__APP_CONFIG__ = { apiUrl, googleClientId, devLogin }`, escapando los
   valores para JS (`js_escape`, [`docker-entrypoint.sh:29-32`](docker-entrypoint.sh:29))
   y sobrescribiendo el archivo **en cada arranque**
   ([`docker-entrypoint.sh:84-92`](docker-entrypoint.sh:84)).

```mermaid
flowchart TD
    A["Contenedor nginx arranca<br/>(docker-entrypoint.d/40-client-config.sh)"] --> B["Lee ENV_FILE<br/>CLIENT_ENV_FILE, default /app/env.properties<br/>(docker-entrypoint.sh:7)"]
    B --> C["Resuelve valores:<br/>entorno → archivo<br/>(resolve_value, docker-entrypoint.sh:36-45)"]
    C --> D{"¿VITE_API_URL definido?"}
    D -->|"Sí"| E["API_URL = VITE_API_URL"]
    D -->|"No"| F{"¿GATEWAY_PUBLIC_URL definido?"}
    F -->|"Sí"| G["API_URL = GATEWAY_PUBLIC_URL"]
    F -->|"No"| H{"¿SPRING_PROFILES_ACTIVE = compose?"}
    H -->|"Sí"| I["API_URL = http://localhost:8079<br/>(DEFAULT_API_URL, docker-entrypoint.sh:11, 71-77)"]
    H -->|"No"| J["Aviso: el cliente usará http://localhost:8080<br/>(docker-entrypoint.sh:79-81)"]
    E --> K["Aplica alias:<br/>GOOGLE_CLIENT_ID, CUENTAS_AUTH_GOOGLE_MODE=dev<br/>(docker-entrypoint.sh:48, 52-57)"]
    G --> K
    I --> K
    J --> K
    K --> L{"¿DEV_LOGIN definido?"}
    L -->|"No"| M["DEV_LOGIN = false<br/>(seguro por defecto, docker-entrypoint.sh:60-62)"]
    L -->|"Sí"| N["Usa el valor"]
    M --> O
    N --> O["Escribe runtime-config.js:<br/>window.__APP_CONFIG__ = { apiUrl, googleClientId, devLogin }<br/>(docker-entrypoint.sh:84-92)"]
    O --> P["nginx arranca<br/>(CMD nginx -g 'daemon off;', Dockerfile:39)"]
    P --> Q["HEALTHCHECK wget /healthz<br/>(Dockerfile:36-37, nginx.conf:31-35)"]
    Q --> R["App lista en :80 (puerto publicado por compose)"]
```

### 3.2 Carga en la app

- [`index.html:9`](index.html:9) carga `<script src="/runtime-config.js">` en el
  `<head>`, **antes** del bundle de la app, de modo que `window.__APP_CONFIG__`
  existe cuando se resuelve la configuración.
- [`src/config/runtime.ts`](src/config/runtime.ts:44): `resolveAppConfig` aplica la
  cascada `window.__APP_CONFIG__` → `import.meta.env` → `DEFAULT_API_URL =
  'http://localhost:8080'` ([`src/config/runtime.ts:13`](src/config/runtime.ts:13)).
  Expones: `getApiUrl()` (línea 56), `isDevLoginEnabled()` (línea 60) y
  `getGoogleClientId()` (línea 64).
- En **desarrollo local** (`npm run dev`) no hay entrypoint: la configuración sale de
  `import.meta.env` (variables `VITE_*`) o del fallback.

```mermaid
graph LR
    EP["env.properties<br/>(montado en /app/env.properties:ro)<br/>+ variables de entorno del contenedor"] -->|"docker-entrypoint.sh:7, 36-45"| EN["Entrypoint<br/>(resuelve y escapa valores)"]
    EN -->|"escribe"| RC["runtime-config.js<br/>window.__APP_CONFIG__<br/>(docker-entrypoint.sh:84-92)"]
    RC -->|"index.html:9 lo carga"| RA["resolveAppConfig<br/>(src/config/runtime.ts:44)"]
    RA -->|"prioridad"| G1["window.__APP_CONFIG__"]
    RA -->|"fallback 1"| G2["import.meta.env (VITE_*)"]
    RA -->|"fallback 2"| G3["http://localhost:8080<br/>(src/config/runtime.ts:13)"]
    G1 --> API["getApiUrl() → API<br/>(src/config/runtime.ts:56)"]
    G2 --> API
    G3 --> API
```

## 4. Tabla de variables de configuración

| Variable | Origen | Default | Efecto |
|---|---|---|---|
| `VITE_API_URL` | Entorno o archivo (`env.properties`) | `http://localhost:8079` (ejemplo en [`env.properties.example:10`](env.properties.example:10)); fallback del cliente `http://localhost:8080` ([`src/config/runtime.ts:13`](src/config/runtime.ts:13)) | URL del API Gateway consumida por el cliente |
| `VITE_GOOGLE_CLIENT_ID` | Entorno o archivo | vacío | Client ID público de Google Identity Services ([`env.properties.example:13`](env.properties.example:13)) |
| `VITE_DEV_LOGIN` | Entorno o archivo | `false` (si nadie lo fija, [`docker-entrypoint.sh:60-62`](docker-entrypoint.sh:60)); ejemplo `true` ([`env.properties.example:16`](env.properties.example:16)) | Habilita login por correo y tokens de pago de prueba |
| `GATEWAY_PUBLIC_URL` | Entorno o archivo | — | Alias de `VITE_API_URL` (2º intento, [`docker-entrypoint.sh:67-69`](docker-entrypoint.sh:67)) |
| `GOOGLE_CLIENT_ID` | Entorno o archivo | — | Alias de `VITE_GOOGLE_CLIENT_ID` ([`docker-entrypoint.sh:48`](docker-entrypoint.sh:48), documentado en [`env.properties.example:19`](env.properties.example:19)) |
| `CUENTAS_AUTH_GOOGLE_MODE` | Archivo (solo `env.properties`) | — | Si vale `dev`, equivale a `VITE_DEV_LOGIN=true` ([`docker-entrypoint.sh:52-57`](docker-entrypoint.sh:52), [`env.properties.example:20`](env.properties.example:20)) |
| `SPRING_PROFILES_ACTIVE` | Archivo (solo `env.properties`) | — | Si vale `compose`, deriva `VITE_API_URL = http://localhost:8079` ([`docker-entrypoint.sh:71-77`](docker-entrypoint.sh:71)) |
| `CLIENT_ENV_FILE` | Entorno del host | `/app/env.properties` (dentro del contenedor) / `../Accounts-microservice/env.properties` (montaje, [`docker-compose.yml:25`](docker-compose.yml:25)) | Ruta del archivo de propiedades montado en el contenedor |
| `CLIENT_IMAGE` | Entorno del host | `ghcr.io/ingesoft-ii/client:latest` ([`docker-compose.yml:20`](docker-compose.yml:20)) | Imagen Docker que usa el compose |
| `CLIENT_HOST_PORT` | Entorno del host | `5174` ([`docker-compose.yml:23`](docker-compose.yml:23)) | Puerto del host publicado hacia el `:80` del contenedor |
| `CUENTAS_NETWORK` | Entorno del host | `accounts-microservice_default` ([`docker-compose.yml:38`](docker-compose.yml:38)) | Nombre de la red Docker a la que se une el cliente |

> `env.properties` **no se versiona**: está en `.gitignore` (líneas 36-41) y el
> ejemplo [`env.properties.example`](env.properties.example:4) indica copiarlo y
> ajustarlo. `.dockerignore` excluye `.env*` y `.env/` del contexto de build
> ([`.dockerignore:7-13`](.dockerignore:7)).

## 5. nginx (`nginx.conf`)

| Location / directiva | Headers / caché | Propósito |
|---|---|---|
| `/assets/` | `expires 1y` + `Cache-Control: public, immutable` | Assets con hash de Vite, caché de largo plazo ([`nginx.conf:12-15`](nginx.conf:12)) |
| `= /index.html` | `Cache-Control: no-cache` | El HTML de la SPA nunca se sirve obsoleto ([`nginx.conf:17-19`](nginx.conf:17)) |
| `= /runtime-config.js` | `default_type application/javascript` + `Cache-Control: no-store` + `try_files $uri =404` | La configuración de runtime se regenera en cada arranque; no debe cachearse ([`nginx.conf:21-25`](nginx.conf:21)) |
| `/` | `try_files $uri $uri/ /index.html` | **SPA fallback**: cualquier ruta inexistente devuelve el HTML de la app ([`nginx.conf:27-29`](nginx.conf:27)) |
| `= /healthz` | `access_log off` + `default_type text/plain` + `return 200 "ok"` | Healthcheck del contenedor ([`nginx.conf:31-35`](nginx.conf:31)) |
| `gzip` | `gzip on` para text/plain, css, javascript, json, svg (mín. 1024 B) | Compresión de respuestas ([`nginx.conf:8-10`](nginx.conf:8)) |

## 6. docker-compose

El servicio `client` ([`docker-compose.yml:18-34`](docker-compose.yml:18)):

| Elemento | Valor | Código |
|---|---|---|
| Imagen | `${CLIENT_IMAGE:-ghcr.io/ingesoft-ii/client:latest}` | [`docker-compose.yml:20`](docker-compose.yml:20) |
| Nombre del contenedor | `client` | [`docker-compose.yml:21`](docker-compose.yml:21) |
| Puerto publicado | `${CLIENT_HOST_PORT:-5174}:80` — **5174 por defecto** | [`docker-compose.yml:23`](docker-compose.yml:23) |
| Volumen | `${CLIENT_ENV_FILE:-../Accounts-microservice/env.properties}:/app/env.properties:ro` (solo lectura) | [`docker-compose.yml:25`](docker-compose.yml:25) |
| Red | externa `accounts` → `${CUENTAS_NETWORK:-accounts-microservice_default}` | [`docker-compose.yml:26-27, 36-39`](docker-compose.yml:26) |
| Reinicio | `unless-stopped` | [`docker-compose.yml:28`](docker-compose.yml:28) |
| Healthcheck | `wget -qO- http://127.0.0.1/healthz`, 15 s / 3 s / 5 reintentos / start-period 5 s | [`docker-compose.yml:29-34`](docker-compose.yml:29) |

**Comandos** (comentarios del propio archivo, [`docker-compose.yml:6-13`](docker-compose.yml:6)):

```bash
# Con la imagen publicada:
docker compose pull
docker compose up -d

# Prueba local sin GHCR (construye y dale el nombre que espera el compose):
docker build -t ghcr.io/ingesoft-ii/client:latest .
docker compose up -d
```

El `env.properties` se monta **desde el checkout hermano** `../Accounts-microservice`
(línea 25) porque el archivo de Cuentas no define `VITE_API_URL`; el entrypoint
compensa eso con `GATEWAY_PUBLIC_URL` o el perfil `compose`
([`docker-entrypoint.sh:64-77`](docker-entrypoint.sh:64)).

## 7. Resolución de inconsistencias (README vs código)

El [`README.md`](README.md:87) describe un flujo **distinto** al vigente. Este
documento manda; el README se corregirá en la TAREA-09 del plan de documentación.

| Aspecto | README (desactualizado) | Código vigente |
|---|---|---|
| **Configuración** | "`VITE_*` se leen de `env.properties` … **durante la build**: el `Dockerfile` copia el archivo al contexto de build, exporta sus variables y ejecuta `npm run build`" ([`README.md:91`](README.md:91), [`README.md:110`](README.md:110)) | **Runtime**: `docker-entrypoint.sh` genera `runtime-config.js` en cada arranque ([`docker-entrypoint.sh:84-92`](docker-entrypoint.sh:84)); el `Dockerfile` **no** copia `env.properties` al contexto ([`Dockerfile:14-20`](Dockerfile:14)) y `.dockerignore` excluye `.env*` (`.dockerignore:7-10`) |
| **Puerto publicado** | Compose publica `5173→80` ([`README.md:89`](README.md:89), [`README.md:95`](README.md:95), [`README.md:99`](README.md:99)) | **5174:80 por defecto**, configurable con `CLIENT_HOST_PORT` ([`docker-compose.yml:23`](docker-compose.yml:23)) |
| **Comentario interno del compose** | — | El propio `docker-compose.yml` tiene un comentario que dice "La app queda en http://localhost:5173" ([`docker-compose.yml:15`](docker-compose.yml:15)), pero el puerto publicado por defecto es **5174** (línea 23) — inconsistencia interna del archivo |
| **`env.properties`** | Copiado en la build y "no queda en la imagen final" ([`README.md:91`](README.md:91)) | **Montado en runtime** en `/app/env.properties:ro` desde `../Accounts-microservice` ([`docker-compose.yml:25`](docker-compose.yml:25)) |
| **Falta de `VITE_*`** | "Si falta alguna `VITE_*` en `env.properties`, la build falla en vez de usar un valor oculto" ([`README.md:99`](README.md:99)) | El entrypoint **deriva** valores (`GATEWAY_PUBLIC_URL`, perfil `compose`) y emite un aviso si no puede resolver `VITE_API_URL` ([`docker-entrypoint.sh:64-81`](docker-entrypoint.sh:64)) |

**Conclusión**: el flujo **vigente es el de configuración en tiempo de ejecución**
(entrypoint → `runtime-config.js`) con el compose publicando **5174** por defecto. Las
frases del README sobre build-time y 5173 están desactualizadas y deben corregirse en
la TAREA-09 del plan de documentación.

## 8. Despliegue local paso a paso

### Con docker compose (recomendado)

1. **Preparar el archivo de propiedades** (no versionado,
   [`.gitignore:36-41`](.gitignore:36)):

   ```bash
   copy env.properties.example env.properties   # Windows
   # (ajusta VITE_API_URL, VITE_GOOGLE_CLIENT_ID, VITE_DEV_LOGIN)
   ```

   El compose por defecto monta `../Accounts-microservice/env.properties`
   ([`docker-compose.yml:25`](docker-compose.yml:25)); si prefieres el del cliente,
   exporta `CLIENT_ENV_FILE=env.properties`.

2. **Levantar el servicio**:

   ```bash
   docker compose pull
   docker compose up -d
   ```

   Para prueba local sin GHCR, primero construye la imagen con el nombre esperado
   ([`docker-compose.yml:10-13`](docker-compose.yml:10)):

   ```bash
   docker build -t ghcr.io/ingesoft-ii/client:latest .
   docker compose up -d
   ```

3. **Abrir la app** en `http://localhost:5174` (o el puerto fijado en
   `CLIENT_HOST_PORT`, [`docker-compose.yml:23`](docker-compose.yml:23)).

### Sin compose (manual)

```bash
docker build -t ghcr.io/ingesoft-ii/client:latest .
docker run --rm -p 5174:80 ghcr.io/ingesoft-ii/client:latest
```

(El `docker-entrypoint.sh` también funciona con variables de entorno del host, por
lo que puedes pasar `-e VITE_API_URL=...` en lugar de montar el archivo.)

### Verificación

- **Healthcheck**: `curl http://localhost:5174/healthz` → `200 ok`
  ([`nginx.conf:31-35`](nginx.conf:31)); el propio contenedor lo comprueba con wget
  ([`Dockerfile:36-37`](Dockerfile:36)).
- **Cabeceras de caché**:
  - `/assets/*` → `Cache-Control: public, immutable` ([`nginx.conf:12-15`](nginx.conf:12)).
  - `/` (index.html) → `Cache-Control: no-cache` ([`nginx.conf:17-19`](nginx.conf:17)).
  - `/runtime-config.js` → `Cache-Control: no-store` ([`nginx.conf:21-25`](nginx.conf:21)).
- **SPA fallback**: una ruta inexistente como `/lobby` devuelve el `index.html`
  ([`nginx.conf:27-29`](nginx.conf:27)).
- **Configuración de runtime**: el log del contenedor muestra `client: configuracion
  de runtime escrita en /usr/share/nginx/html/runtime-config.js (origen: …)`
  ([`docker-entrypoint.sh:94`](docker-entrypoint.sh:94)).

## 9. Requisitos del entorno

- **Build (imagen Docker)**: **Node 22** — etapa `node:22-alpine`
  ([`Dockerfile:11`](Dockerfile:11)).
- **Desarrollo local**: el [`README.md:7`](README.md:7) pide **Node.js 20 o
  superior** y npm 10+. *Nota*: la imagen de build usa Node 22; el requisito del
  README es el mínimo para desarrollo local, no un error de configuración — se
  señala aquí la diferencia sin cambiar nada.
- **Despliegue**: Docker + Docker Compose; red externa `accounts-microservice_default`
  compartida con el compose de Cuentas ([`docker-compose.yml:36-39`](docker-compose.yml:36)).

---

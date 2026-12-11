# CI/CD — Killer Protocol (Cliente Web)

---

## 1. Visión general

El pipeline de integración y despliegue continuo del cliente consta de **dos workflows
de GitHub Actions**:

| Workflow | Archivo | Propósito |
|---|---|---|
| `ci` | [`.github/workflows/ci.yml`](.github/workflows/ci.yml) | Pruebas (`npm test`), build (`npm run build`) y —solo en PR— un **despliegue de prueba** con imagen Docker y smoke test de la app servida |
| `docker` | [`.github/workflows/docker.yml`](.github/workflows/docker.yml) | **Publicación de la imagen** en GHCR (`ghcr.io/ingesoft-ii/client`) con sus etiquetas |

La publicación de imagen en GHCR vive en `docker.yml` (comentario del propio `ci.yml`,
[`.github/workflows/ci.yml:6`](.github/workflows/ci.yml:6)); `ci.yml` se encadena con
la protección de rama: el estado `ci` es requisito de fusión en `main`
([`README.md:124`](README.md:124)).

```mermaid
flowchart TD
    A["PR hacia main"] --> B["Workflow ci<br/>(pull_request, ci.yml:9-10)"]
    B --> C["Trabajo ci:<br/>npm ci → npm test → npm run build<br/>(ci.yml:31-38)"]
    C --> D{"¿Estado ci OK?"}
    D -->|"No"| E["PR bloqueada<br/>(requisito de fusión,<br/>README.md:124)"]
    D -->|"Sí"| F["Trabajo deploy-test (solo PR,<br/>ci.yml:42)"]
    F --> G["Build client:pr-test<br/>(buildx, push: false, load: true)<br/>(ci.yml:51-59)"]
    G --> H["Contenedor en 8080:80<br/>+ espera activa /healthz (30 s)<br/>(ci.yml:61-74)"]
    H --> I["Smoke test:<br/>healthz, index, SPA fallback,<br/>immutable, no-cache<br/>(ci.yml:76-105)"]
    I --> J["Logs siempre + limpieza<br/>(ci.yml:107-113)"]
    J --> K["PR lista para fusionar"]

    L["Push a main"] --> M["Workflow ci<br/>(push, ci.yml:11-12)"]
    M --> N["Trabajo ci<br/>(npm ci/test/build)"]
    L --> O["Workflow docker<br/>(push rama main, docker.yml:6-7)"]
    O --> P["Login GHCR + etiquetas<br/>(docker.yml:25-41)"]
    P --> Q["Build y push a GHCR<br/>(docker.yml:43-49)"]

    R["Tag v*"] --> S["Workflow docker<br/>(tags, docker.yml:8)"]
    S --> T["Login GHCR + etiquetas semver<br/>(docker.yml:38-41)"]
    T --> U["Build y push a GHCR<br/>con versión (docker.yml:43-49)"]
```

## 2. Workflow `ci` (`.github/workflows/ci.yml`)

### Disparadores

| Evento | Configuración | Línea |
|---|---|---|
| `pull_request` | `branches: [main]` | [`.github/workflows/ci.yml:8-10`](.github/workflows/ci.yml:8) |
| `push` | `branches: [main]` | [`.github/workflows/ci.yml:11-12`](.github/workflows/ci.yml:11) |

**Permisos**: `contents: read` ([`.github/workflows/ci.yml:14-15`](.github/workflows/ci.yml:14)) —
solo lectura del repositorio, sin permisos de publicación.

### Trabajo `ci` — "Pruebas y build"

| Paso | Acción / comando | Línea |
|---|---|---|
| Checkout | `actions/checkout@v4` | [`.github/workflows/ci.yml:22-23`](.github/workflows/ci.yml:22) |
| Node.js | `actions/setup-node@v4`, `node-version: 22`, `cache: npm` | [`.github/workflows/ci.yml:25-29`](.github/workflows/ci.yml:25) |
| Instalar dependencias | `npm ci` | [`.github/workflows/ci.yml:31-32`](.github/workflows/ci.yml:31) |
| Pruebas | `npm test` (= `vitest run`, [`package.json:10`](package.json:10)) | [`.github/workflows/ci.yml:34-35`](.github/workflows/ci.yml:34) |
| Build | `npm run build` (= `tsc -b && vite build`, [`package.json:8`](package.json:8)) | [`.github/workflows/ci.yml:37-38`](.github/workflows/ci.yml:37) |

**Rol**: el trabajo `ci` es el **requisito de fusión en `main`** — el estado `ci` es
obligatorio en la protección de rama del repositorio
([`README.md:124`](README.md:124)). El runner es `ubuntu-latest`
([`.github/workflows/ci.yml:20`](.github/workflows/ci.yml:20)).

## 3. Trabajo `deploy-test` (solo PR)

Segundo trabajo del mismo workflow, con condición
`if: github.event_name == 'pull_request'`
([`.github/workflows/ci.yml:40-42`](.github/workflows/ci.yml:40)): **solo se ejecuta
en pull requests**, no en pushes a `main`.

| Paso | Detalle | Línea |
|---|---|---|
| Checkout | `actions/checkout@v4` | [`.github/workflows/ci.yml:45-46`](.github/workflows/ci.yml:45) |
| Docker Buildx | `docker/setup-buildx-action@v3` | [`.github/workflows/ci.yml:48-49`](.github/workflows/ci.yml:48) |
| Build de la imagen | `docker/build-push-action@v6`: `context: .`, `push: false`, `load: true`, `tags: client:pr-test`, `build-args: VITE_API_URL=http://localhost:8080` | [`.github/workflows/ci.yml:51-59`](.github/workflows/ci.yml:51) |
| Levantar el contenedor | `docker run -d --name client-pr -p 8080:80 client:pr-test` + bucle de espera activa de `/healthz` hasta 30 s (falla y vuelca logs si no responde) | [`.github/workflows/ci.yml:61-74`](.github/workflows/ci.yml:61) |
| Smoke test | Verificaciones de la app servida (tabla abajo) | [`.github/workflows/ci.yml:76-105`](.github/workflows/ci.yml:76) |
| Logs del contenedor | `docker logs client-pr` con `if: always()` | [`.github/workflows/ci.yml:107-109`](.github/workflows/ci.yml:107) |
| Limpieza | `docker rm -f client-pr` con `if: always()` | [`.github/workflows/ci.yml:111-113`](.github/workflows/ci.yml:111) |

### Smoke test (5 verificaciones)

| Verificación | Cómo se comprueba | Línea |
|---|---|---|
| `/healthz` devuelve "ok" | `curl -fsS "$BASE/healthz" \| grep -q "ok"` | [`.github/workflows/ci.yml:81-82`](.github/workflows/ci.yml:81) |
| `index.html`: 200 + `<div id="root">` + referencia a `assets/index-` | `curl -w "%{http_code}"` → 200; `grep -q '<div id="root">'`; `grep -q 'assets/index-'` | [`.github/workflows/ci.yml:84-88`](.github/workflows/ci.yml:84) |
| SPA fallback: `/lobby` devuelve el mismo `index.html` | `diff -q /tmp/index.html /tmp/lobby.html` | [`.github/workflows/ci.yml:90-93`](.github/workflows/ci.yml:90) |
| Asset con hash: 200 + `cache-control: public, immutable` | Extrae `assets/index-*.js` del HTML; `curl -sI` → 200 y grep del header | [`.github/workflows/ci.yml:95-100`](.github/workflows/ci.yml:95) |
| `index.html` sin caché: `cache-control: no-cache` | `curl -sI "$BASE/" \| grep -qi "cache-control: no-cache"` | [`.github/workflows/ci.yml:102-103`](.github/workflows/ci.yml:102) |

Estas reglas de caché corresponden a [`nginx.conf`](nginx.conf:12) (documentado en
[`docs/05-DESPLIEGUE.md`](docs/05-DESPLIEGUE.md), sección 5): `assets` con
`public, immutable` 1 año, `index.html` con `no-cache` y SPA fallback con
`try_files`.

> **Nota sobre el `build-args VITE_API_URL`**
> ([`.github/workflows/ci.yml:58-59`](.github/workflows/ci.yml:58)): el deploy-test
> pasa `VITE_API_URL=http://localhost:8080` como argumento de build. **El flujo
> vigente de configuración es en tiempo de ejecución** (el entrypoint
> [`docker-entrypoint.sh`](docker-entrypoint.sh:84) genera `runtime-config.js` en cada
> arranque; ver [`docs/05-DESPLIEGUE.md`](docs/05-DESPLIEGUE.md), sección 3), y el
> cliente da prioridad a `window.__APP_CONFIG__` sobre `import.meta.env`
> ([`src/config/runtime.ts:44-54`](src/config/runtime.ts:44)). Por tanto, el
> `build-args` es **herencia del enfoque build-time** del README y **no tiene efecto
> en la configuración runtime** del contenedor: el smoke test funciona porque la app
> cae en el default de runtime (`http://localhost:8080`,
> [`src/config/runtime.ts:13`](src/config/runtime.ts:13)) y el healthcheck, el
> `index.html` y el SPA fallback no dependen de la URL del API. No se documenta como
> mecanismo de configuración.

## 4. Workflow `docker` (publicación en GHCR)

### Disparadores

| Evento | Configuración | Línea |
|---|---|---|
| `push` a `main` | `branches: [main]` | [`.github/workflows/docker.yml:6-7`](.github/workflows/docker.yml:6) |
| `push` de tags | `tags: ['v*']` | [`.github/workflows/docker.yml:8`](.github/workflows/docker.yml:8) |
| `workflow_dispatch` | (ejecución manual) | [`.github/workflows/docker.yml:9`](.github/workflows/docker.yml:9) |

**Permisos**: `contents: read` + `packages: write`
([`.github/workflows/docker.yml:11-13`](.github/workflows/docker.yml:11)) — lectura
del repositorio y escritura en el registro de paquetes (GHCR).

### Pasos del trabajo `docker`

| Paso | Detalle | Línea |
|---|---|---|
| Checkout | `actions/checkout@v4` | [`.github/workflows/docker.yml:19-20`](.github/workflows/docker.yml:19) |
| Docker Buildx | `docker/setup-buildx-action@v3` | [`.github/workflows/docker.yml:22-23`](.github/workflows/docker.yml:22) |
| Login en GHCR | `docker/login-action@v3`: `registry: ghcr.io`, `username: ${{ github.actor }}`, `password: ${{ secrets.GITHUB_TOKEN }}` | [`.github/workflows/docker.yml:25-30`](.github/workflows/docker.yml:25) |
| Calcular etiquetas | `docker/metadata-action@v5` para `ghcr.io/ingesoft-ii/client` | [`.github/workflows/docker.yml:32-36`](.github/workflows/docker.yml:32) |
| Build y push | `docker/build-push-action@v6`: `context: .`, `push: true`, tags y labels del paso anterior | [`.github/workflows/docker.yml:43-49`](.github/workflows/docker.yml:43) |

### Etiquetas de imagen

| Etiqueta | Regla | Condición |
|---|---|---|
| `sha-<corto>` | `type=sha,prefix=sha-` | Siempre |
| `latest` | `type=raw,value=latest,enable={{is_default_branch}}` | Solo rama por defecto (`main`) |
| `{{version}}` | `type=semver,pattern={{version}}` | Solo en tags `v*` |
| `{{major}}.{{minor}}` | `type=semver,pattern={{major}}.{{minor}}` | Solo en tags `v*` |

(Fuentes: [`.github/workflows/docker.yml:37-41`](.github/workflows/docker.yml:37);
descripción coincidente en [`README.md:129`](README.md:129).)

```mermaid
flowchart LR
    A["Evento"] --> B{"Origen del evento"}
    B -->|"push a main<br/>(docker.yml:6-7)"| C["Login GHCR<br/>(GITHUB_TOKEN, docker.yml:25-30)"]
    B -->|"tag v*<br/>(docker.yml:8)"| C
    B -->|"workflow_dispatch<br/>(docker.yml:9)"| C
    C --> D["metadata-action<br/>(docker.yml:32-41)"]
    D --> E{"Tipo de evento"}
    E -->|"rama main"| F["Etiquetas:<br/>sha-<corto> + latest<br/>(docker.yml:38-39)"]
    E -->|"tag v*"| G["Etiquetas:<br/>sha-<corto> + {{version}}<br/>+ {{major}}.{{minor}}<br/>(docker.yml:38-41)"]
    F --> H["Build y push<br/>(docker.yml:43-49)"]
    G --> H
    H --> I["ghcr.io/ingesoft-ii/client<br/>publicada en GHCR"]
```

La imagen publicada es la que consume el [`docker-compose.yml`](docker-compose.yml:20)
(`${CLIENT_IMAGE:-ghcr.io/ingesoft-ii/client:latest}`) y la que usa
`docker build -t ghcr.io/ingesoft-ii/client:latest .` en el despliegue local
(ver [`docs/05-DESPLIEGUE.md`](docs/05-DESPLIEGUE.md), secciones 2, 6 y 8).

## 5. Matriz de eventos y resultados

| Evento | Workflow | Jobs | Resultado |
|---|---|---|---|
| PR hacia `main` | [`ci.yml`](.github/workflows/ci.yml:8) | `ci` + `deploy-test` (solo PR, [`.github/workflows/ci.yml:42`](.github/workflows/ci.yml:42)) | Pruebas + build + imagen de prueba con smoke test; **no publica imagen**; `ci` es requisito de fusión ([`README.md:124`](README.md:124)) |
| Push a `main` | [`ci.yml`](.github/workflows/ci.yml:11) | `ci` | Pruebas + build; **no publica imagen** (la publicación está en `docker.yml`, [`ci.yml:6`](.github/workflows/ci.yml:6)) |
| Push a `main` | [`docker.yml`](.github/workflows/docker.yml:6) | `docker` | **Publica** `sha-<corto>` y `latest` en GHCR |
| Tag `v*` | [`docker.yml`](.github/workflows/docker.yml:8) | `docker` | **Publica** `sha-<corto>`, `{{version}}` y `{{major}}.{{minor}}` en GHCR |
| `workflow_dispatch` | [`docker.yml`](.github/workflows/docker.yml:9) | `docker` | Publicación manual con las reglas de etiqueta según rama/tag |

## 6. Requisitos y permisos

| Requisito | Detalle | Fuente |
|---|---|---|
| Permisos `ci.yml` | `contents: read` | [`.github/workflows/ci.yml:14-15`](.github/workflows/ci.yml:14) |
| Permisos `docker.yml` | `contents: read` + `packages: write` | [`.github/workflows/docker.yml:11-13`](.github/workflows/docker.yml:11) |
| Node.js | Versión **22** con caché npm en el trabajo `ci` | [`.github/workflows/ci.yml:28`](.github/workflows/ci.yml:28) |
| Runner | `ubuntu-latest` en ambos workflows | [`.github/workflows/ci.yml:20, 43`](.github/workflows/ci.yml:20), [`.github/workflows/docker.yml:17`](.github/workflows/docker.yml:17) |
| Token de GHCR | `secrets.GITHUB_TOKEN` del workflow (no se incluye ningún secreto en este documento) | [`.github/workflows/docker.yml:30`](.github/workflows/docker.yml:30) |
| Imagen de referencia | `ghcr.io/ingesoft-ii/client` para el compose y la construcción local | [`docker-compose.yml:20`](docker-compose.yml:20), [`docs/05-DESPLIEGUE.md`](docs/05-DESPLIEGUE.md) |
| Build de la imagen | La misma `Dockerfile` multi-stage que sirve el runtime (etapa build `node:22-alpine`, etapa runtime `nginx:alpine`) | [`Dockerfile:11-39`](Dockerfile:11), [`docs/05-DESPLIEGUE.md`](docs/05-DESPLIEGUE.md) |

## 7. Referencias

- [`README.md`](README.md:120) — líneas 120-129: descripción actual del CI (trabajo
  `ci` con `npm ci`/`npm test`/`npm run build` y trabajo `deploy-test` con smoke test)
  y de la publicación (`ghcr.io/ingesoft-ii/client`, etiquetas `sha-<corto>` y
  `latest`, y versiones en tags `v*`). El README se refactoriza en la TAREA-09 del
  plan de documentación.
- [`docker-compose.yml`](docker-compose.yml:20) — consumo de la imagen
  (`CLIENT_IMAGE` con default `ghcr.io/ingesoft-ii/client:latest`) y despliegue local
  descrito en [`docs/05-DESPLIEGUE.md`](docs/05-DESPLIEGUE.md).
- [`docs/05-DESPLIEGUE.md`](docs/05-DESPLIEGUE.md) — imagen Docker, entrypoint de
  configuración runtime y reglas de nginx que valida el smoke test.

---

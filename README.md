# Killer Protocol — Cliente Web

Cliente web (launcher) para el backend de microservicios de Killer Protocol. Construido con React 18, TypeScript y Vite.

## Requisitos

- Node.js 20 o superior
- npm 10 o superior

## Instalación

```bash
npm install
```

## Variables de entorno

Copia `env.properties.example` a `env.properties` y configura:

- `VITE_API_URL`: URL del API Gateway (por defecto: `http://localhost:8080`)
- `VITE_GOOGLE_CLIENT_ID`: Client ID de Google Identity Services (opcional)
- `VITE_DEV_LOGIN`: `true` para mostrar login por correo y tokens de pago de prueba

## Desarrollo

```bash
npm run dev
```

La aplicación estará disponible en `http://localhost:5173`.

## Scripts

- `npm run dev`: Inicia el servidor de desarrollo
- `npm run build`: Construye la aplicación para producción
- `npm run preview`: Sirve la build de producción localmente
- `npm test`: Ejecuta las pruebas con Vitest
- `npm run test:watch`: Ejecuta las pruebas en modo watch
- `npm run test:coverage`: Ejecuta las pruebas con cobertura
- `npm run lint`: Ejecuta ESLint
- `npm run lint:fix`: Corrige errores de ESLint automáticamente
- `npm run format`: Formatea el código con Prettier

## Estructura del proyecto

```
src/
├── api/           # Capa de acceso a la API (única que conoce URLs y formatos)
├── auth/          # Autenticación y autorización
├── components/    # Componentes reutilizables
├── i18n/          # Textos de la interfaz (español)
├── mocks/         # Handlers MSW para pruebas
├── pages/         # Páginas de la aplicación
├── App.tsx        # Componente principal
├── main.tsx       # Punto de entrada
└── routes.tsx     # Definición de rutas
```

## Arquitectura

- **Capa API aislada**: Solo `src/api` conoce las URLs y formatos del backend
- **React Query**: Gestión de estado del servidor con caché y reintentos
- **MSW**: Mock Service Worker para pruebas sin backend real
- **CSS Modules**: Estilos encapsulados por componente
- **Layout**: `AppLayout` con barra de navegación (CSS Modules)

## Pruebas

El proyecto usa Vitest y MSW para probar la integración con la API:

```bash
npm test
```

Los handlers MSW simulan las respuestas del contrato `01-CONTRATOS-COMUNES.md`.

## Despliegue

### Build estático

```bash
npm run build
```

Los archivos estáticos se generan en `dist/`. Sirve este directorio con nginx o cualquier servidor web estático.

### Imagen Docker (nginx, puerto 80)

La imagen se construye en dos etapas (`node:22` compila, `nginx:alpine` sirve) y expone el **puerto 80**. El compose de `Platform` la publica como servicio `client` (5173→80) con la imagen `ghcr.io/ingesoft-ii/client`.

**Despliegue local con compose:** basta `docker compose up -d --build`. Las variables `VITE_*` se leen de `env.properties` (raíz, no versionado) **durante la build**: el `Dockerfile` copia el archivo al contexto de build, exporta sus variables y ejecuta `npm run build` (Vite las incrusta en el bundle). El archivo **no queda en la imagen final** (se elimina de la etapa de build y la etapa runtime nunca lo copia):

```bash
copy env.properties.example env.properties   # Windows (ajusta valores)
docker compose up -d --build                 # construye y sirve en 5173
docker compose down                          # detiene y elimina
```

El servicio se une a la red externa `accounts-microservice_default` (la del compose de Cuentas) y publica `5173:80`. `VITE_API_URL` debe apuntar al Gateway **accesible desde el navegador** (puerto publicado del host), p. ej. `http://localhost:8079`. Si falta alguna `VITE_*` en `env.properties`, la build falla en vez de usar un valor oculto.

**Construcción manual (sin compose):**

```bash
docker build -t client .
docker run --rm -p 5173:80 client
```

La app queda en `http://localhost:5173`.

**Variables de build** (se leen de `env.properties` en la build; no son ARG del compose):

| Variable | Descripción |
|---|---|
| `VITE_API_URL` | URL del API Gateway accesible desde el navegador |
| `VITE_GOOGLE_CLIENT_ID` | Client ID de Google Identity Services |
| `VITE_DEV_LOGIN` | Login por correo y tokens de pago de prueba |

**Integración con `Platform/compose`** (override `build`, clones hermanos): el bloque del servicio `client` usa `build.context: ../Client` y publica `5173:80`. Si se usa la imagen publicada, se fija la etiqueta con `KP_CLIENT_TAG` en `compose/.env`.

### CI (pruebas, build y despliegue de prueba)

El workflow `.github/workflows/ci.yml` se ejecuta en cada *pull request* contra `main` y en cada push a `main`:

- **Trabajo `ci`:** `npm ci`, `npm test` y `npm run build` (obligatorio; el estado `ci` es requisito de fusión en la protección de `main`).
- **Trabajo `deploy-test` (solo en PR):** construye la imagen Docker (misma build que producción), levanta el contenedor y hace un smoke test del despliegue — healthcheck `/healthz`, `index.html` servido, fallback de la SPA (rutas inexistentes como `/lobby` devuelven `index.html`), assets con hash respondiendo `200` con caché `immutable` e `index.html` con `no-cache`. Al finalizar adjunta los logs del contenedor. No publica la imagen a GHCR.

### Publicación de la imagen

El workflow `.github/workflows/docker.yml` construye y publica `ghcr.io/ingesoft-ii/client` en cada push a `main` (etiquetas `sha-<corto>` y `latest`) y en tags `v*` (etiquetas de versión). Requiere los permisos de organización descritos en `P00` Parte A.

## Contrato

Este cliente consume las APIs definidas en `contracts/01-CONTRATOS-COMUNES.md` a través del API Gateway.

## Estructura

```
contracts/        # Contratos vendorizados (01, 02) — SOLO LECTURA
.env/             # Documentos del proyecto (plan, memoria PROGRESS.md, preguntas y cambios
                 # al contrato) — entorno oculto, no versionado
env.properties    # Variables de entorno (no versionado; ver env.properties.example)
Dockerfile        # Imagen de producción (node:22 → nginx:alpine, puerto 80)
nginx.conf        # Configuración del servidor nginx para la build estática
.dockerignore     # Archivos excluidos del contexto de build
.github/workflows/
├── ci.yml        # CI: pruebas + build + despliegue de prueba en PR
└── docker.yml    # Publica la imagen en ghcr.io/ingesoft-ii/client
```

## Licencia

Ver `LICENSE`.

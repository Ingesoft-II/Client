# Killer Protocol — Cliente Web

Cliente web (launcher) para el backend de microservicios de Killer Protocol
(lobby, tienda, perfil, moderación). Construido con React 18, TypeScript y Vite.

## Documentación

| Documento | Ruta | Contenido |
|---|---|---|
| 01 · Arquitectura | [docs/01-ARQUITECTURA.md](docs/01-ARQUITECTURA.md) | Capas, componentes y decisiones de diseño |
| 02 · Contrato de API | [docs/02-API-CONTRATO.md](docs/02-API-CONTRATO.md) | Endpoints y tipos consumidos vía API Gateway |
| 03 · Flujos | [docs/03-FLUJOS.md](docs/03-FLUJOS.md) | Flujos de usuario y datos (lobby, tienda, reportes, moderación) |
| 04 · Autenticación | [docs/04-AUTENTICACION.md](docs/04-AUTENTICACION.md) | Login Google + 2FA, tokens, roles y rutas protegidas |
| 05 · Despliegue | [docs/05-DESPLIEGUE.md](docs/05-DESPLIEGUE.md) | Docker, nginx, runtime-config, compose y variables |
| 06 · CI/CD | [docs/06-CI-CD.md](docs/06-CI-CD.md) | Workflows GitHub Actions, smoke tests y publicación GHCR |
| 07 · Pruebas | [docs/07-PRUEBAS.md](docs/07-PRUEBAS.md) | Vitest, MSW, cobertura y escritura de pruebas |

## Requisitos e instalación

Node.js 20+ y npm 10+. Instala las dependencias con `npm install`.

## Desarrollo

Ejecuta `npm run dev` y abre `http://localhost:5173` (dev server de Vite,
`vite.config.ts:8`).

**Configuración**: copia `env.properties.example` a `env.properties` y ajusta:

- `VITE_API_URL`: URL del API Gateway accesible desde el navegador. El example
  usa `http://localhost:8079`; si no se define, el fallback de runtime es
  `http://localhost:8080` (`src/config/runtime.ts:13`).
- `VITE_GOOGLE_CLIENT_ID`: Client ID público de Google Identity Services.
- `VITE_DEV_LOGIN`: `true` activa login por correo y tokens de pago de prueba.

## Scripts

| Script | Descripción |
|---|---|
| `npm run dev` | Servidor de desarrollo (puerto 5173) |
| `npm run build` | `tsc -b && vite build` (build de producción) |
| `npm run preview` | Sirve la build de producción localmente |
| `npm test` | Pruebas con Vitest |
| `npm run test:watch` | Pruebas en modo watch |
| `npm run test:coverage` | Pruebas con cobertura |
| `npm run lint` | ESLint |
| `npm run lint:fix` | ESLint con corrección automática |
| `npm run format` | Prettier |

## Estructura del proyecto

```
src/
├── api/           # Acceso a la API (única capa que conoce URLs y formatos)
├── auth/          # Autenticación, 2FA y control de acceso
├── components/    # Componentes reutilizables
├── config/        # Configuración en runtime (window.__APP_CONFIG__)
├── i18n/          # Textos de la interfaz (español)
├── mocks/         # Handlers MSW para pruebas
├── pages/         # Páginas de la aplicación
├── App.tsx        # Componente principal
├── main.tsx       # Punto de entrada
└── routes.tsx     # Rutas

Dockerfile             # Imagen multi-stage node:22 → nginx:alpine (puerto 80)
docker-compose.yml     # Despliegue local (imagen ghcr.io/ingesoft-ii/client)
docker-entrypoint.sh   # Genera runtime-config.js al arrancar el contenedor
nginx.conf             # Servidor estático (SPA fallback, /healthz)
env.properties.example # Plantilla de variables de entorno
.github/workflows/     # ci.yml y docker.yml
.env/                  # Plan de documentación (TAREA-01…09)
```

## Arquitectura

- **Capa API aislada**: solo `src/api` conoce URLs y formatos del backend.
- **React Query**: estado del servidor con caché y reintentos.
- **MSW**: mocks de API para pruebas sin backend real.
- **CSS Modules**: estilos encapsulados por componente.
- **Configuración runtime**: `docker-entrypoint.sh` genera `runtime-config.js`
  con `window.__APP_CONFIG__`; no se recompila para cambiar la URL.

Detalle en [docs/01-ARQUITECTURA.md](docs/01-ARQUITECTURA.md).

## Pruebas

`npm test` ejecuta Vitest con MSW simulando el contrato de
[docs/02-API-CONTRATO.md](docs/02-API-CONTRATO.md). Detalle en
[docs/07-PRUEBAS.md](docs/07-PRUEBAS.md).

## Despliegue

- Imagen multi-stage: `node:22-alpine` compila y `nginx:alpine` sirve `dist/`
  en el puerto 80 con healthcheck `/healthz`.
- Configuración **runtime**: `docker-entrypoint.sh` lee el `env.properties`
  montado y escribe `runtime-config.js` en cada arranque.
- El compose publica `5174:80` por defecto (`CLIENT_HOST_PORT`) con la imagen
  `ghcr.io/ingesoft-ii/client`; el 5173 es solo el dev server.

Pasos completos y variables en [docs/05-DESPLIEGUE.md](docs/05-DESPLIEGUE.md).

## CI/CD

- [`ci.yml`](.github/workflows/ci.yml): pruebas + build en PR y push a `main`
  (requisito de fusión).
- [`docker.yml`](.github/workflows/docker.yml): publica la imagen en GHCR
  (`ghcr.io/ingesoft-ii/client`) en push a `main` y tags `v*`.

Detalle en [docs/06-CI-CD.md](docs/06-CI-CD.md).

## Licencia

Ver [LICENSE](LICENSE).

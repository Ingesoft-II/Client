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

```bash
npm run build
```

Los archivos estáticos se generan en `dist/`. Sirve este directorio con nginx o cualquier servidor web estático.

## Contrato

Este cliente consume las APIs definidas en `contracts/01-CONTRATOS-COMUNES.md` a través del API Gateway.

## Estructura

```
contracts/        # Contratos vendorizados (01, 02) — SOLO LECTURA
.env/             # Documentos del proyecto (plan, memoria PROGRESS.md, preguntas y cambios
                 # al contrato) — entorno oculto, no versionado
env.properties    # Variables de entorno (no versionado; ver env.properties.example)
```

## Licencia

Ver `LICENSE`.

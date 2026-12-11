# syntax=docker/dockerfile:1

# ============================================================================
# Cliente web · Killer Protocol
# Imagen de servicio estático (nginx):
#   - etapa 1: node:22-alpine compila la app (tsc -b && vite build).
#   - etapa 2: nginx:alpine sirve dist/ en el puerto 80.
#

# ---------------------------------------------------------------- etapa 1 ---
FROM node:22-alpine AS build
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY tsconfig.json tsconfig.app.json tsconfig.node.json ./
COPY vite.config.ts eslint.config.js index.html ./
COPY public/ ./public/
COPY src/ ./src/

RUN npm run build

# ---------------------------------------------------------------- etapa 2 ---
FROM nginx:alpine AS runtime

COPY nginx.conf /etc/nginx/conf.d/default.conf

COPY --from=build /app/dist /usr/share/nginx/html

COPY docker-entrypoint.sh /docker-entrypoint.d/40-client-config.sh
RUN chmod +x /docker-entrypoint.d/40-client-config.sh

EXPOSE 80

HEALTHCHECK --interval=15s --timeout=3s --start-period=5s --retries=5 \
    CMD wget -qO- http://127.0.0.1/healthz || exit 1

CMD ["nginx", "-g", "daemon off;"]
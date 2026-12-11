#!/bin/sh
# ============================================================================
# Script de arranque del cliente web · Killer Protocol
# ============================================================================
set -eu

ENV_FILE="${CLIENT_ENV_FILE:-/app/env.properties}"
CONFIG_FILE="/usr/share/nginx/html/runtime-config.js"

# URL del Gateway usada si el despliegue es el perfil `compose` de Cuentas.
DEFAULT_API_URL="http://localhost:8079"

# --- Obtiene una variable de entorno sin reventar con `set -u` -------------
env_value() {
  eval "printf '%s' \"\${$1:-}\""
}

# --- Lee KEY=value del archivo montado (ignora vacíos y comentarios) -------
file_value() {
  _key="$1"
  [ -f "$ENV_FILE" ] || return 0
  _line=$(grep -E "^[[:space:]]*${_key}[[:space:]]*=" "$ENV_FILE" | tail -n 1 || true)
  [ -n "$_line" ] || return 0
  printf '%s' "${_line#*=}" | tr -d '\r' \
    | sed -e 's/^[[:space:]]*//' -e 's/[[:space:]]*$//'
}

# --- Deja el valor listo para JS: sin controles, con \ y " escapados -------
js_escape() {
  printf '%s' "$1" | tr -d '\000-\010\013\014\016-\037' \
    | sed -e 's/\\/\\\\/g' -e 's/"/\\"/g'
}

# Resuelve la primera variable de `entorno` o `archivo` que tenga valor.
# Uso: resolve_value VAR1 VAR2 ...
resolve_value() {
  _value=""
  for _name in "$@"; do
    _value=$(env_value "$_name")
    [ -n "$_value" ] && break
    _value=$(file_value "$_name")
    [ -n "$_value" ] && break
  done
  printf '%s' "$_value"
}

API_URL=$(resolve_value VITE_API_URL)
GOOGLE_CLIENT_ID=$(resolve_value VITE_GOOGLE_CLIENT_ID GOOGLE_CLIENT_ID)
DEV_LOGIN=$(resolve_value VITE_DEV_LOGIN)

# Alias: si no hay VITE_DEV_LOGIN, se deriva del modo de auth de Cuentas.
if [ -z "$DEV_LOGIN" ]; then
  _auth_mode=$(file_value CUENTAS_AUTH_GOOGLE_MODE)
  if [ "$_auth_mode" = "dev" ]; then
    DEV_LOGIN="true"
  fi
fi

# Modo desarrollo: si nadie lo fijó, se DESACTIVA (seguro por defecto).
if [ -z "$DEV_LOGIN" ]; then
  DEV_LOGIN="false"
fi

# --- URL del API Gateway ---------------------------------------------------
# El env.properties de Cuentas no define VITE_API_URL, así que se intenta
# GATEWAY_PUBLIC_URL y, en último caso, se deriva del perfil `compose`.
if [ -z "$API_URL" ]; then
  API_URL=$(resolve_value GATEWAY_PUBLIC_URL)
fi

if [ -z "$API_URL" ]; then
  _profile=$(file_value SPRING_PROFILES_ACTIVE)
  if [ "$_profile" = "compose" ]; then
    API_URL="$DEFAULT_API_URL"
    echo "client: VITE_API_URL ausente; usando el Gateway del perfil compose (${API_URL})" >&2
  fi
fi

if [ -z "$API_URL" ]; then
  echo "client: AVISO - sin VITE_API_URL ni GATEWAY_PUBLIC_URL; el cliente usara http://localhost:8080" >&2
fi

# --- Escribe la configuración ----------------------------------------------
{
  echo '// Generado por docker-entrypoint.sh al arrancar el contenedor.'
  echo '// No editar: se sobrescribe en cada arranque con el archivo montado.'
  printf 'window.__APP_CONFIG__ = {'
  printf '"apiUrl":"%s",' "$(js_escape "$API_URL")"
  printf '"googleClientId":"%s",' "$(js_escape "$GOOGLE_CLIENT_ID")"
  printf '"devLogin":"%s"' "$(js_escape "$DEV_LOGIN")"
  printf '};\n'
} > "$CONFIG_FILE"

echo "client: configuracion de runtime escrita en ${CONFIG_FILE} (origen: ${ENV_FILE})"

# nginx arranca a continuación (lo lanza el /docker-entrypoint.sh de la imagen).
exit 0
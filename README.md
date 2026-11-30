# Client web (Prototipo 2)

Cliente web estático para consumir el microservicio Matchmaking. La URL se configura en `config.js` (valor local por defecto: `http://localhost:8082`), se puede sobrescribir mediante `window.MATCHMAKING_API_URL` o con el parámetro `?api=` en la URL del cliente. El token JWT se conserva solo en memoria; cerrar sesión o recargar elimina la sesión.

## Ejecutar en local

1. Inicia el backend desde `Matchmaking-microservice` con `./mvnw spring-boot:run` (Windows: `mvnw.cmd spring-boot:run`). Está disponible en `http://localhost:8082`.
2. Desde esta carpeta ejecuta `python -m http.server 5173`, o abre `index.html` con la extensión Live Server de VS Code (origen permitido por defecto: `http://localhost:5500`).
3. Abre `http://localhost:5173` o `http://localhost:5500` e inicia sesión con una cuenta registrada en el backend.

Para ejecutar ambos proyectos en la misma computadora, deja la configuración por defecto. Para usar otro backend, edita `apiBaseUrl` en `config.js` o abre, por ejemplo, `http://localhost:5173/?api=http%3A%2F%2F192.168.1.20%3A8082`. `localhost` siempre significa la computadora donde se abre el navegador. Si otra computadora de la red ejecuta el backend, sustituye `192.168.1.20` por la IP accesible de esa computadora y configura en el backend `CORS_ALLOWED_ORIGINS` con el origen exacto del cliente (por ejemplo, `http://192.168.1.10:5173`). El backend debe ser accesible por la red y su puerto 8082 no debe estar bloqueado por el firewall.

Las cuentas y tickets del backend se guardan en memoria y se pierden cuando se detiene o reinicia el proceso. Para registrar una cuenta de demostración en PowerShell, con el backend iniciado, ejecuta:

```powershell
$body = @{ playerId = "demo-player"; email = "demo@example.com"; password = "DemoPass123!"; role = "CASUAL" } | ConvertTo-Json
Invoke-RestMethod -Method Post -Uri http://localhost:8082/api/auth/register -ContentType "application/json" -Body $body
```

## Flujo integrado

Login (`POST /api/auth/login`), listado (`GET /api/matchmaking/tickets`), detalle (`GET /api/matchmaking/tickets/{id}`), creación arcade/ranked (`POST /api/matchmaking/tickets/{arcade|ranked}`) y cancelación (`DELETE /api/matchmaking/tickets/{id}`). Las operaciones protegidas envían `Authorization: Bearer <JWT>`. Un 401 lleva al formulario de login; un 403 muestra permiso insuficiente.

## Arquitectura del cliente

`index.html` y `styles.css` presentan la interfaz; `app.js` coordina eventos, estado y renderizado; `api.js` contiene el cliente HTTP/repositorio (`MatchmakingApi`) que agrega el Bearer y mapea 401/403. Así la interfaz no ejecuta `fetch` directamente.

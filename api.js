export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

/** HTTP client for the matchmaking API; the UI never calls fetch directly. */
export class MatchmakingApi {
  constructor(baseUrl, onUnauthorized = () => {}) {
    this.baseUrl = baseUrl.replace(/\/$/, "");
    this.onUnauthorized = onUnauthorized;
    this.token = null;
  }

  setToken(token) { this.token = token; }

  async request(path, { auth = true, ...options } = {}) {
    const headers = { "Content-Type": "application/json", ...(options.headers || {}) };
    if (auth && this.token) headers.Authorization = `Bearer ${this.token}`;
    let response;
    try { response = await fetch(`${this.baseUrl}${path}`, { ...options, headers }); }
    catch { throw new ApiError(0, "No se pudo conectar con el servidor. Comprueba la URL y vuelve a intentar."); }
    if (response.status === 401) {
      this.setToken(null);
      this.onUnauthorized();
      throw new ApiError(401, "Tu sesión venció. Inicia sesión de nuevo.");
    }
    const data = response.status === 204 ? null : await response.json().catch(() => null);
    if (!response.ok) {
      const message = response.status === 403
        ? "Tu rol no tiene permiso para esta operación."
        : data?.error || `La solicitud falló (${response.status}).`;
      throw new ApiError(response.status, message);
    }
    return data;
  }

  login(email, password) {
    return this.request("/api/auth/login", {
      auth: false,
      method: "POST",
      body: JSON.stringify({ email, password })
    });
  }

  listTickets() { return this.request("/api/matchmaking/tickets"); }
  getTicket(id) { return this.request(`/api/matchmaking/tickets/${encodeURIComponent(id)}`); }
  createTicket(mode, payload) {
    return this.request(`/api/matchmaking/tickets/${mode}`, { method: "POST", body: JSON.stringify(payload) });
  }
  cancelTicket(id) {
    return this.request(`/api/matchmaking/tickets/${encodeURIComponent(id)}`, { method: "DELETE" });
  }
}

(() => {
  const baseUrl = (window.MATCHMAKING_CONFIG?.apiBaseUrl || "").replace(/\/$/, "");
  const state = { token: null, tickets: [], selected: null };
  const $ = (selector) => document.querySelector(selector);
  const notice = (message, kind = "success") => { const box = $("#notice"); box.textContent = message; box.className = kind; box.hidden = false; };
  const showLogin = () => { state.token = null; $("#login-panel").hidden = false; $("#app-panel").hidden = true; $("#detail").hidden = true; };
  async function request(path, options = {}) {
    const headers = { "Content-Type": "application/json", ...(options.headers || {}) };
    if (state.token) headers.Authorization = `Bearer ${state.token}`;
    let response;
    try { response = await fetch(`${baseUrl}${path}`, { ...options, headers }); }
    catch { throw new Error("No se pudo conectar con el servidor. Comprueba la URL y vuelve a intentar."); }
    if (response.status === 401) { showLogin(); throw new Error("Tu sesión venció. Inicia sesión de nuevo."); }
    if (response.status === 403) throw new Error("Tu rol no tiene permiso para esta operación.");
    const data = response.status === 204 ? null : await response.json().catch(() => null);
    if (!response.ok) throw new Error(data?.error || `La solicitud falló (${response.status}).`);
    return data;
  }
  async function loadTickets() {
    $("#loading").hidden = false; $("#empty").hidden = true; $("#tickets").replaceChildren();
    try {
      state.tickets = await request("/api/matchmaking/tickets");
      $("#empty").hidden = state.tickets.length !== 0;
      for (const ticket of state.tickets) {
        const li = document.createElement("li"); li.className = "ticket";
        const text = document.createElement("span"); text.textContent = `${ticket.id} · ${ticket.status} · ${ticket.partidaId || "sin partida"}`;
        const button = document.createElement("button"); button.className = "secondary"; button.textContent = "Ver detalle"; button.addEventListener("click", () => showDetail(ticket.id));
        li.append(text, button); $("#tickets").append(li);
      }
    } catch (error) { notice(error.message, "error"); }
    finally { $("#loading").hidden = true; }
  }
  async function showDetail(id) {
    try { state.selected = await request(`/api/matchmaking/tickets/${encodeURIComponent(id)}`); $("#detail pre").textContent = JSON.stringify(state.selected, null, 2); $("#detail").hidden = false; }
    catch (error) { notice(error.message, "error"); }
  }
  $("#login-form").addEventListener("submit", async (event) => {
    event.preventDefault(); const button = event.currentTarget.querySelector("button"); button.disabled = true;
    try {
      const form = new FormData(event.currentTarget);
      const result = await request("/api/auth/login", { method: "POST", body: JSON.stringify({ email: form.get("email"), password: form.get("password") }) });
      state.token = result.accessToken; $("#login-panel").hidden = true; $("#app-panel").hidden = false; notice("Sesión iniciada correctamente."); await loadTickets();
    } catch (error) { notice(error.message, "error"); }
    finally { button.disabled = false; }
  });
  $("#queue-form").addEventListener("submit", async (event) => {
    event.preventDefault(); const button = event.currentTarget.querySelector("button"); button.disabled = true;
    try {
      const form = new FormData(event.currentTarget); const mode = form.get("mode");
      const payload = { playerIds: form.get("players").split(/\r?\n/).map((id) => id.trim()).filter(Boolean), region: form.get("region"), latencyMs: Number(form.get("latencyMs")) };
      const ticket = await request(`/api/matchmaking/tickets/${mode}`, { method: "POST", body: JSON.stringify(payload) });
      notice(`Ticket creado: ${ticket.id} (${ticket.status}).`); await loadTickets(); await showDetail(ticket.id);
    } catch (error) { notice(error.message, "error"); }
    finally { button.disabled = false; }
  });
  $("#cancel").addEventListener("click", async () => {
    if (!state.selected) return;
    try { state.selected = await request(`/api/matchmaking/tickets/${encodeURIComponent(state.selected.id)}`, { method: "DELETE" }); $("#detail pre").textContent = JSON.stringify(state.selected, null, 2); notice("Ticket cancelado."); await loadTickets(); }
    catch (error) { notice(error.message, "error"); }
  });
  $("#refresh").addEventListener("click", loadTickets);
  $("#logout").addEventListener("click", showLogin);
})();

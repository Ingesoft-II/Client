import { MatchmakingApi } from "./api.js";

(() => {
  const baseUrl = (window.MATCHMAKING_CONFIG?.apiBaseUrl || "").replace(/\/$/, "");
  const state = { token: null, tickets: [], selected: null };
  const $ = (selector) => document.querySelector(selector);
  const notice = (message, kind = "success") => { const box = $("#notice"); box.textContent = message; box.className = kind; box.hidden = false; };
  const showLogin = () => { state.token = null; api?.setToken(null); $("#login-panel").hidden = false; $("#app-panel").hidden = true; $("#detail").hidden = true; };
  const api = new MatchmakingApi(baseUrl, showLogin);
  async function loadTickets() {
    $("#loading").hidden = false; $("#empty").hidden = true; $("#tickets").replaceChildren();
    try {
      state.tickets = await api.listTickets();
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
    try { state.selected = await api.getTicket(id); $("#detail pre").textContent = JSON.stringify(state.selected, null, 2); $("#detail").hidden = false; }
    catch (error) { notice(error.message, "error"); }
  }
  $("#login-form").addEventListener("submit", async (event) => {
    event.preventDefault(); const button = event.currentTarget.querySelector("button"); button.disabled = true;
    try {
      const form = new FormData(event.currentTarget);
      const result = await api.login(form.get("email"), form.get("password"));
      state.token = result.accessToken; api.setToken(state.token); $("#login-panel").hidden = true; $("#app-panel").hidden = false; notice("Sesión iniciada correctamente."); await loadTickets();
    } catch (error) { notice(error.message, "error"); }
    finally { button.disabled = false; }
  });
  $("#queue-form").addEventListener("submit", async (event) => {
    event.preventDefault(); const button = event.currentTarget.querySelector("button"); button.disabled = true;
    try {
      const form = new FormData(event.currentTarget); const mode = form.get("mode");
      const payload = { playerIds: form.get("players").split(/\r?\n/).map((id) => id.trim()).filter(Boolean), region: form.get("region"), latencyMs: Number(form.get("latencyMs")) };
      const ticket = await api.createTicket(mode, payload);
      notice(`Ticket creado: ${ticket.id} (${ticket.status}).`); await loadTickets(); await showDetail(ticket.id);
    } catch (error) { notice(error.message, "error"); }
    finally { button.disabled = false; }
  });
  $("#cancel").addEventListener("click", async () => {
    if (!state.selected) return;
    try { state.selected = await api.cancelTicket(state.selected.id); $("#detail pre").textContent = JSON.stringify(state.selected, null, 2); notice("Ticket cancelado."); await loadTickets(); }
    catch (error) { notice(error.message, "error"); }
  });
  $("#refresh").addEventListener("click", loadTickets);
  $("#logout").addEventListener("click", showLogin);
})();

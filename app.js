import { MatchmakingApi } from "./api.js";
import { createTicketsStore } from "./ticketViemModel.js";

(() => {
  const baseUrl = (window.MATCHMAKING_CONFIG?.apiBaseUrl || "").replace(/\/$/, "");
  const $ = (selector) => document.querySelector(selector);

  const api = new MatchmakingApi(baseUrl, () => showLogin());
  const store = createTicketsStore(api);

  function showLogin() {
    api.setToken(null);
    store.reset();
    $("#login-panel").hidden = false;
    $("#app-panel").hidden = true;
  }

  // Renderizado: traduce el estado del store a DOM.
  function render(state) {
    const box = $("#notice");
    box.hidden = !state.notice;
    if (state.notice) { box.textContent = state.notice.message; box.className = state.notice.kind; }

    $("#loading").hidden = state.status !== "loading";
    $("#empty").hidden = state.status !== "empty";

    const list = $("#tickets");
    list.replaceChildren();
    for (const ticket of state.tickets) {
      const li = document.createElement("li"); li.className = "ticket";
      const text = document.createElement("span");
      text.textContent = `${ticket.id} · ${ticket.status} · ${ticket.partidaId || "sin partida"}`;
      const button = document.createElement("button");
      button.className = "secondary"; button.textContent = "Ver detalle";
      button.addEventListener("click", () => store.showDetail(ticket.id));
      li.append(text, button); list.append(li);
    }

    $("#detail").hidden = !state.selected;
    if (state.selected) $("#detail pre").textContent = JSON.stringify(state.selected, null, 2);
  }
  store.subscribe(render);

  $("#login-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const button = event.currentTarget.querySelector("button"); button.disabled = true;
    try {
      const form = new FormData(event.currentTarget);
      const result = await api.login(form.get("email"), form.get("password"));
      api.setToken(result.accessToken);
      $("#login-panel").hidden = true; $("#app-panel").hidden = false;
      store.setNotice("Sesión iniciada correctamente.");
      await store.loadTickets();
    } catch (error) { store.setNotice(error.message, "error"); }
    finally { button.disabled = false; }
  });

  $("#queue-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const button = event.currentTarget.querySelector("button"); button.disabled = true;
    const form = new FormData(event.currentTarget);
    await store.createTicket({
      mode: form.get("mode"), players: form.get("players"),
      region: form.get("region"), latencyMs: form.get("latencyMs")
    });
    button.disabled = false;
  });

  $("#cancel").addEventListener("click", () => store.cancelSelected());
  $("#refresh").addEventListener("click", () => store.loadTickets());
  $("#logout").addEventListener("click", showLogin);
})();

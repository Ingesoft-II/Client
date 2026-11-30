/** Lógica de presentación sin DOM: estado + acciones. `api` se inyecta. */

export function parsePlayerIds(text) {
  return String(text ?? "").split(/\r?\n/).map((id) => id.trim()).filter(Boolean);
}

export function buildTicketPayload({ players, region, latencyMs }) {
  return { playerIds: parsePlayerIds(players), region, latencyMs: Number(latencyMs) };
}

const initialState = () => ({
  status: "idle", // idle | loading | ready | empty | error
  tickets: [],
  selected: null,
  errorMessage: null,
  notice: null // { message, kind: "success" | "error" } | null
});

export function createTicketsStore(api) {
  let state = initialState();
  const listeners = new Set();

  const setState = (patch) => {
    state = { ...state, ...patch };
    listeners.forEach((listener) => listener(state));
  };
  const errorNotice = (error) => ({ message: error.message, kind: "error" });

  async function loadTickets() {
    setState({ status: "loading", errorMessage: null });
    try {
      const tickets = await api.listTickets();
      setState({ tickets, status: tickets.length === 0 ? "empty" : "ready" });
    } catch (error) {
      setState({ tickets: [], status: "error", errorMessage: error.message, notice: errorNotice(error) });
    }
  }

  async function showDetail(id) {
    try {
      setState({ selected: await api.getTicket(id) });
    } catch (error) {
      setState({ notice: errorNotice(error) });
    }
  }

  async function createTicket(values) {
    try {
      const ticket = await api.createTicket(values.mode, buildTicketPayload(values));
      setState({ notice: { message: `Ticket creado: ${ticket.id} (${ticket.status}).`, kind: "success" } });
      await loadTickets();
      await showDetail(ticket.id);
    } catch (error) {
      setState({ notice: errorNotice(error) });
    }
  }

  async function cancelSelected() {
    if (!state.selected) return;
    try {
      const cancelled = await api.cancelTicket(state.selected.id);
      setState({ selected: cancelled, notice: { message: "Ticket cancelado.", kind: "success" } });
      await loadTickets();
    } catch (error) {
      setState({ notice: errorNotice(error) });
    }
  }

  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    setNotice: (message, kind = "success") => setState({ notice: { message, kind } }),
    reset: () => setState(initialState()),
    loadTickets,
    showDetail,
    createTicket,
    cancelSelected
  };
}
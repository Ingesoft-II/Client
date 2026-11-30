import { describe, expect, it, vi } from "vitest";
import { buildTicketPayload, createTicketsStore, parsePlayerIds } from "../ticketViewModel.js";
import { http, HttpResponse } from "msw";
import { ApiError, MatchmakingApi } from "../api.js";
import { server } from "./server.js";

const makeApi = (overrides = {}) => ({
  listTickets: vi.fn().mockResolvedValue([]),
  getTicket: vi.fn(),
  createTicket: vi.fn(),
  cancelTicket: vi.fn(),
  ...overrides
});

describe("ticketsStore (lógica de presentación)", () => {
  it("ante un error de red el estado pasa a 'error' con el mensaje", async () => {
    const networkError = new ApiError(0, "No se pudo conectar con el servidor.");
    const store = createTicketsStore(makeApi({ listTickets: vi.fn().mockRejectedValue(networkError) }));

    await store.loadTickets();

    const state = store.getState();
    expect(state.status).toBe("error");
    expect(state.errorMessage).toBe("No se pudo conectar con el servidor.");
    expect(state.tickets).toEqual([]);
    expect(state.notice).toEqual({ message: "No se pudo conectar con el servidor.", kind: "error" });
  });

  it("una lista vacía produce el estado 'empty'", async () => {
    const store = createTicketsStore(makeApi({ listTickets: vi.fn().mockResolvedValue([]) }));

    await store.loadTickets();

    expect(store.getState().status).toBe("empty");
    expect(store.getState().tickets).toEqual([]);
  });

  it("pasa por 'loading' y termina en 'ready' cuando hay tickets", async () => {
    const tickets = [{ id: "t1", status: "SEARCHING" }];
    const store = createTicketsStore(makeApi({ listTickets: vi.fn().mockResolvedValue(tickets) }));
    const statuses = [];
    store.subscribe((s) => statuses.push(s.status));

    await store.loadTickets();

    expect(statuses).toEqual(["loading", "ready"]);
    expect(store.getState().tickets).toEqual(tickets);
  });

  it("crear un ticket llama a la API con el modo y payload correctos, recarga y selecciona el detalle", async () => {
    const created = { id: "t9", status: "SEARCHING" };
    const api = makeApi({
      createTicket: vi.fn().mockResolvedValue(created),
      listTickets: vi.fn().mockResolvedValue([created]),
      getTicket: vi.fn().mockResolvedValue(created)
    });
    const store = createTicketsStore(api);

    await store.createTicket({ mode: "ranked", players: "p1\n\n  p2  \n", region: "sa-east", latencyMs: "40" });

    expect(api.createTicket).toHaveBeenCalledWith("ranked", { playerIds: ["p1", "p2"], region: "sa-east", latencyMs: 40 });
    expect(api.listTickets).toHaveBeenCalledTimes(1);
    expect(store.getState().selected).toEqual(created);
    expect(store.getState().status).toBe("ready");
    expect(store.getState().notice.kind).toBe("success");
  });

  it("cancelar actualiza 'selected' y recarga la lista", async () => {
    const cancelled = { id: "t1", status: "CANCELLED" };
    const api = makeApi({
      getTicket: vi.fn().mockResolvedValue({ id: "t1", status: "SEARCHING" }),
      cancelTicket: vi.fn().mockResolvedValue(cancelled),
      listTickets: vi.fn().mockResolvedValue([cancelled])
    });
    const store = createTicketsStore(api);
    await store.showDetail("t1");

    await store.cancelSelected();

    expect(api.cancelTicket).toHaveBeenCalledWith("t1");
    expect(store.getState().selected).toEqual(cancelled);
    expect(api.listTickets).toHaveBeenCalledTimes(1);
  });

  it("cancelar sin ticket seleccionado no llama a la API", async () => {
    const api = makeApi();
    const store = createTicketsStore(api);

    await store.cancelSelected();

    expect(api.cancelTicket).not.toHaveBeenCalled();
  });

  it("reset vuelve al estado inicial", async () => {
    const store = createTicketsStore(makeApi({ listTickets: vi.fn().mockResolvedValue([{ id: "t1" }]) }));
    await store.loadTickets();

    store.reset();

    expect(store.getState()).toMatchObject({ status: "idle", tickets: [], selected: null, notice: null });
  });
});

describe("helpers del formulario", () => {
  it("parsePlayerIds descarta líneas vacías y recorta espacios (incluye CRLF)", () => {
    expect(parsePlayerIds("a\r\n b \n\n   \nc")).toEqual(["a", "b", "c"]);
  });

  it("buildTicketPayload convierte la latencia a número", () => {
    expect(buildTicketPayload({ players: "x", region: "us", latencyMs: "25" }))
      .toEqual({ playerIds: ["x"], region: "us", latencyMs: 25 });
  });
});

describe("Jugador casual sin acceso a clasificatoria", () => {
  it("al entrar a la cola ranked recibe 403 y no queda incluido en la cola", async () => {
    const BASE = "http://localhost:8082";
    let rankedCalls = 0;
    let listCalls = 0;
    server.use(
      http.post(`${BASE}/api/matchmaking/tickets/ranked`, () => {
        rankedCalls += 1;
        return HttpResponse.json({ error: "forbidden" }, { status: 403 });
      }),
      http.get(`${BASE}/api/matchmaking/tickets`, () => {
        listCalls += 1;
        return HttpResponse.json([]);
      })
    );
    const onUnauthorized = vi.fn();
    const api = new MatchmakingApi(BASE, onUnauthorized);
    api.setToken("jwt-casual");
    const store = createTicketsStore(api);

    await store.createTicket({ mode: "ranked", players: "p1", region: "sa-east", latencyMs: "38" });

    expect(rankedCalls).toBe(1);                       // sí lo intentó
    expect(store.getState().notice).toEqual({
      message: "Tu rol no tiene permiso para esta operación.",
      kind: "error"
    });
    expect(store.getState().selected).toBeNull();      // no se creó ni seleccionó ticket
    expect(store.getState().tickets).toEqual([]);      // la lista no cambió
    expect(listCalls).toBe(0);                         // no se recargó como si hubiera éxito
    expect(onUnauthorized).not.toHaveBeenCalled();     // 403 ≠ sesión vencida
    expect(api.token).toBe("jwt-casual");              // la sesión sigue activa
  });
});
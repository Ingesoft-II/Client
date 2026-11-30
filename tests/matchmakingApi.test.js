import { describe, expect, it, vi } from "vitest";
import { http, HttpResponse } from "msw";
import { ApiError, MatchmakingApi } from "../api.js";
import { server } from "./server.js";

const BASE = "http://localhost:8082";

const makeApi = (onUnauthorized = vi.fn()) => ({
  api: new MatchmakingApi(`${BASE}/`, onUnauthorized), // la "/" final debe normalizarse
  onUnauthorized
});

describe("MatchmakingApi (integración con MSW)", () => {
  it("login exitoso: envía credenciales como JSON, sin Authorization, y devuelve el accessToken", async () => {
    let seen;
    server.use(
      http.post(`${BASE}/api/auth/login`, async ({ request }) => {
        seen = { auth: request.headers.get("authorization"), body: await request.json() };
        return HttpResponse.json({ accessToken: "jwt-123" });
      })
    );
    const { api } = makeApi();
    api.setToken("token-viejo");

    const result = await api.login("a@b.com", "secret");

    expect(result).toEqual({ accessToken: "jwt-123" });
    expect(seen.body).toEqual({ email: "a@b.com", password: "secret" });
    expect(seen.auth).toBeNull();
  });

  it("listTickets exitoso: devuelve el arreglo mapeado y envía Bearer <JWT>", async () => {
    const tickets = [{ id: "t1", status: "SEARCHING", partidaId: null }];
    let auth;
    server.use(
      http.get(`${BASE}/api/matchmaking/tickets`, ({ request }) => {
        auth = request.headers.get("authorization");
        return HttpResponse.json(tickets);
      })
    );
    const { api } = makeApi();
    api.setToken("jwt-123");

    await expect(api.listTickets()).resolves.toEqual(tickets);
    expect(auth).toBe("Bearer jwt-123");
  });

  it("401: lanza ApiError(401), limpia el token e invoca onUnauthorized", async () => {
    let calls = 0;
    let lastAuth;
    server.use(
      http.get(`${BASE}/api/matchmaking/tickets`, ({ request }) => {
        calls += 1;
        lastAuth = request.headers.get("authorization");
        return HttpResponse.json({ error: "expired" }, { status: 401 });
      })
    );
    const { api, onUnauthorized } = makeApi();
    api.setToken("jwt-vencido");

    const error = await api.listTickets().catch((e) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect(error.status).toBe(401);
    expect(error.message).toBe("Tu sesión venció. Inicia sesión de nuevo.");
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
    expect(api.token).toBeNull();

    await api.listTickets().catch(() => {}); // siguiente request ya sin Bearer
    expect(calls).toBe(2);
    expect(lastAuth).toBeNull();
  });

  it("403: mensaje de permiso insuficiente y NO cierra la sesión", async () => {
    server.use(http.get(`${BASE}/api/matchmaking/tickets`, () => new HttpResponse(null, { status: 403 })));
    const { api, onUnauthorized } = makeApi();
    api.setToken("jwt");

    const error = await api.listTickets().catch((e) => e);

    expect(error.status).toBe(403);
    expect(error.message).toBe("Tu rol no tiene permiso para esta operación.");
    expect(onUnauthorized).not.toHaveBeenCalled();
    expect(api.token).toBe("jwt");
  });

  it("error del servidor: usa data.error cuando existe", async () => {
    server.use(http.get(`${BASE}/api/matchmaking/tickets/t1`, () => HttpResponse.json({ error: "Ticket inválido" }, { status: 400 })));
    const { api } = makeApi();

    const error = await api.getTicket("t1").catch((e) => e);

    expect(error.status).toBe(400);
    expect(error.message).toBe("Ticket inválido");
  });

  it("error de red: ApiError con status 0", async () => {
    server.use(http.get(`${BASE}/api/matchmaking/tickets`, () => HttpResponse.error()));
    const { api } = makeApi();

    const error = await api.listTickets().catch((e) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect(error.status).toBe(0);
  });

  it("createTicket usa la ruta del modo (arcade/ranked) y envía el payload", async () => {
    const paths = [];
    let body;
    server.use(
      http.post(`${BASE}/api/matchmaking/tickets/:mode`, async ({ request, params }) => {
        paths.push(params.mode);
        body = await request.json();
        return HttpResponse.json({ id: "t2", status: "SEARCHING" }, { status: 201 });
      })
    );
    const { api } = makeApi();
    const payload = { playerIds: ["p1"], region: "sa-east", latencyMs: 38 };

    await api.createTicket("arcade", payload);
    await api.createTicket("ranked", payload);

    expect(paths).toEqual(["arcade", "ranked"]);
    expect(body).toEqual(payload);
  });

  it("cancelTicket: DELETE con id codificado; una respuesta 204 devuelve null", async () => {
    let seen;
    server.use(
      http.delete(`${BASE}/api/matchmaking/tickets/:id`, ({ request }) => {
        seen = { method: request.method, path: new URL(request.url).pathname };
        return new HttpResponse(null, { status: 204 });
      })
    );
    const { api } = makeApi();

    await expect(api.cancelTicket("a/b c")).resolves.toBeNull();
    expect(seen).toEqual({ method: "DELETE", path: "/api/matchmaking/tickets/a%2Fb%20c" });
  });
});

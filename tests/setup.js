import { afterAll, afterEach, beforeAll } from "vitest";
import { server } from "./server.js";

// Cualquier request sin handler falla: evita que una prueba toque la red real.
beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());


import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Ni el store ni MatchmakingApi tocan el DOM; Node ya trae fetch/Request/Response.
    environment: "node",
    include: ["tests/**/*.test.js"],
    setupFiles: ["tests/setup.js"],
    coverage: { provider: "v8", include: ["api.js", "ticketsStore.js"] }
  }
});

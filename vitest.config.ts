import { defineConfig } from "vitest/config";

// Its own file, so the tests run without vite.config.ts's React Router and Shopify set-up.
export default defineConfig({
  test: { include: ["app/**/*.test.ts"] },
});

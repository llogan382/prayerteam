import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    globalSetup: ["./test/global-setup.ts"],
    // Integration tests on real Postgres, each hashing passwords for its
    // own Members, with files in parallel: CI's two cores need longer than
    // Vitest's 5-second default.
    testTimeout: 20_000,
  },
});

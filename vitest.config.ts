import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    // Test against core's source, not its build output.
    alias: {
      "@friend-computer/core": fileURLToPath(new URL("packages/core/src/index.ts", import.meta.url)),
      "@friend-computer/content": fileURLToPath(new URL("packages/content/src/index.ts", import.meta.url)),
    },
  },
  test: {
    include: ["packages/*/src/**/*.test.ts"],
    passWithNoTests: true,
  },
});

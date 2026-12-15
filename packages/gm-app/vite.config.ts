import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

// Built into dist/ and served by the GM server (D21). In dev the server runs Vite as
// middleware with this config (`npm run dev:gm`); there is no separate Vite port.
export default defineConfig({
  resolve: {
    // Use core's source directly, so core changes need no rebuild.
    alias: {
      "@friend-computer/core": fileURLToPath(new URL("../core/src/index.ts", import.meta.url)),
      "@friend-computer/content": fileURLToPath(new URL("../content/src/index.ts", import.meta.url)),
    },
  },
});

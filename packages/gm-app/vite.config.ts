import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

export default defineConfig({
  resolve: {
    // Use core's source directly in dev, so core changes need no rebuild.
    alias: { "@friend-computer/core": fileURLToPath(new URL("../core/src/index.ts", import.meta.url)) },
  },
  server: { port: 47321, strictPort: true, host: "localhost" },
  preview: { port: 47321, strictPort: true, host: "localhost" },
});

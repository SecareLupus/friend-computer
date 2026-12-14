import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

// Builds the Foundry system's single ES module. Foundry loads it via system.json.
export default defineConfig({
  resolve: {
    alias: { "@friend-computer/core": fileURLToPath(new URL("../core/src/index.ts", import.meta.url)) },
  },
  build: {
    lib: { entry: "src/main.ts", formats: ["es"], fileName: () => "friend-computer.mjs" },
    outDir: "dist",
    emptyOutDir: true,
    sourcemap: true,
    minify: false,
    target: "es2023",
  },
});

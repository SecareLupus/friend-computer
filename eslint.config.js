import js from "@eslint/js";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["**/dist/**", "**/node_modules/**"] },
  js.configs.recommended,
  ...tseslint.configs.strict,
  {
    // Node dev scripts.
    files: ["scripts/**/*.mjs", "e2e/**/*.mjs"],
    languageOptions: { globals: { process: "readonly", console: "readonly", setTimeout: "readonly", clearTimeout: "readonly", URL: "readonly" } },
  },
  {
    // Code passed to page.evaluate runs in the Foundry or console page.
    files: ["e2e/**/*.mjs"],
    languageOptions: { globals: { game: "readonly", Scene: "readonly", document: "readonly", localStorage: "readonly", globalThis: "readonly" } },
  },
  {
    // Tests index into results they just asserted on; `!` is clearer than guards there.
    files: ["**/*.test.ts"],
    rules: { "@typescript-eslint/no-non-null-assertion": "off" },
  },
  {
    // D3: core stays platform-agnostic. DOM/Node globals are already compile errors
    // via core's tsconfig (lib ES2024, no types); this blocks imports too.
    files: ["packages/core/**/*.ts"],
    rules: {
      "no-restricted-imports": ["error", {
        patterns: [
          { group: ["node:*", "fs", "path", "http", "https", "net", "child_process"], message: "core must not use Node APIs (D3)." },
          { group: ["@friend-computer/*"], message: "core must not depend on other workspace packages (D3)." },
        ],
      }],
    },
  },
);

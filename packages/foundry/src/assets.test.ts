import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PATTERN_IDS, patternSvg, TOKEN_FILES } from "@friend-computer/core";

/** The shipped SVGs must match core's definitions (regenerate with `npm run assets:foundry`). */
describe("Foundry assets (M3.6)", () => {
  const file = (path: string) => readFileSync(new URL(`../assets/${path}`, import.meta.url), "utf8");
  it("every pattern file matches core", () => {
    for (const id of PATTERN_IDS) expect(file(`patterns/${id}.svg`), id).toBe(patternSvg(id));
  });
  it("every token file matches core", () => {
    for (const t of TOKEN_FILES) expect(file(`tokens/${t.name}`), t.name).toBe(t.svg);
  });
});

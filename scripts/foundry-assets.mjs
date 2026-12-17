// Writes the Foundry system's pattern and token SVGs from core's definitions (M3.6).
// Run after building core: `npm run assets:foundry`. A test checks the files stay in step.
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const core = await import(new URL("../packages/core/dist/index.js", import.meta.url).href);
const out = fileURLToPath(new URL("../packages/foundry/assets/", import.meta.url));
mkdirSync(`${out}patterns`, { recursive: true });
mkdirSync(`${out}tokens`, { recursive: true });
for (const id of core.PATTERN_IDS) writeFileSync(`${out}patterns/${id}.svg`, core.patternSvg(id));
for (const t of core.TOKEN_FILES) writeFileSync(`${out}tokens/${t.name}`, t.svg);
console.log(`wrote ${String(core.PATTERN_IDS.length)} patterns and ${String(core.TOKEN_FILES.length)} tokens`);

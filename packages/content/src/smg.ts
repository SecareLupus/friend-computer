import { fnv1a, referencedRules, validMissionPack, type Grammar, type GrammarChoice, type MissionPack, type MissionSectionSpec } from "@friend-computer/core";

/**
 * Importer for the Paranoia Super Mission Generator's grammar data (D10): a user-supplied
 * pack, never shipped by us. Accepts its `grammar-data.js` (or the same object as JSON),
 * parsed as JSON text, never executed. The generator's known AI-written choices are
 * identified by hash, so we ship none of their text; the GM can leave them out.
 */

/** (rule, FNV-1a of the choice text) for the choices SMG lists as AI-written. */
export const SMG_AI_CHOICES: readonly (readonly [string, string])[] = [
  ["briefing_room", "aa6ef30f"], ["briefing_room", "7ce4d774"], ["briefing_room", "dafa2652"],
  ["briefing_room", "b86826e6"], ["briefing_room", "de357a57"], ["briefing_room", "61247eda"],
  ["floating_rumor", "3a1a8809"], ["floating_rumor", "dc4de36c"], ["floating_rumor", "951d9908"],
  ["floating_rumor", "af709ffd"], ["floating_rumor", "b87dcb51"], ["floating_rumor", "fbaf434f"],
  ["floating_rumor", "708922c5"], ["floating_rumor", "579a3154"], ["floating_rumor", "c65d61c8"],
  ["floating_rumor", "d7a0eb1a"], ["floating_rumor", "131ccbd7"],
];

const PLAYER_SECTIONS = /^(mission name|background|mission alert|mission briefing|mission|outfitting|r&d equipment)$/i;

/** Sections from the start template: each `{expr}` titled by the heading before it. */
export function sectionsFromTemplate(template: string): MissionSectionSpec[] {
  const out: MissionSectionSpec[] = [];
  let heading = "";
  const counts = new Map<string, number>();
  for (const line of template.split("\n")) {
    const exprs = [...line.matchAll(/\{[@$]?[A-Za-z_][A-Za-z0-9_.]*\}/g)].map((m) => m[0]);
    const text = line.replace(/\{[^}]*\}/g, "").replace(/[*_]/g, "").replace(/^\s*(\d+\.|-)\s*/, "").replace(/\s*-\s*$/, "").trim();
    if (exprs.length === 0) {
      if (text !== "") heading = text.replace(/:$/, "");
      continue;
    }
    for (const expr of exprs) {
      const base = text !== "" ? text : heading !== "" ? heading : (referencedRules(expr)[0] ?? "Section").replace(/_/g, " ");
      const title = /mission_name/.test(expr) ? "Mission name" : base.replace(/\s*\(.*\)\s*$/, "");
      const n = (counts.get(title) ?? 0) + 1;
      counts.set(title, n);
      out.push({ title: n > 1 || exprs.length > 1 ? `${title} ${String(n)}` : title, expr, audience: PLAYER_SECTIONS.test(title) ? "players" : "gm" });
    }
  }
  return out;
}

export function importSmgPack(text: string): MissionPack | string {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return "no JSON object found";
  let raw: unknown;
  try {
    raw = JSON.parse(text.slice(start, end + 1));
  } catch {
    return "not valid JSON (export the grammar data, or use the generator's grammar-data.js)";
  }
  const all = raw as Record<string, unknown>;
  const mission = (typeof all.mission === "object" && all.mission !== null ? all.mission : all) as Record<string, unknown>;
  const ai = new Set(SMG_AI_CHOICES.map(([r, h]) => `${r}:${h}`));
  const grammar: Record<string, GrammarChoice[]> = {};
  for (const [name, choices] of Object.entries(mission)) {
    if (!Array.isArray(choices)) return `rule ${name} is not a list`;
    grammar[name] = choices.map((c: unknown) => {
      const x = c as { value?: unknown; weight?: unknown };
      const value = typeof x.value === "string" ? x.value : "";
      const weight = typeof x.weight === "number" ? x.weight : 1;
      return ai.has(`${name}:${fnv1a(value)}`) ? { value, weight, ai: true } : { value, weight };
    });
  }
  const startRule = grammar.start?.[0]?.value;
  if (startRule === undefined) return "no start rule";
  const pack: MissionPack = {
    id: "smg",
    name: "Super Mission Generator (imported)",
    source: "Paranoia Super Mission Generator grammar, supplied by the user. Not shipped with friend-computer.",
    grammar: grammar as Grammar,
    sections: sectionsFromTemplate(startRule).slice(0, 48),
    objectives: [{ title: "Secret society mission", visibility: "secret", scope: "each", rules: ["secret_society_mission_duo"] }],
  };
  return validMissionPack(pack) ? pack : "the grammar is too large or malformed";
}

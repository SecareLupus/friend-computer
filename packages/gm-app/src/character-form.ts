import {
  blankCharacter,
  CLEARANCES,
  MBDS,
  SKILL_LABELS,
  SKILLS_BY_STAT,
  STAT_LABELS,
  STATS,
  WOUNDS,
  type BridgeUser,
  type CharacterData,
  type GearItem,
  type Mbd,
  type Skill,
  type Stat,
  type Wound,
} from "@friend-computer/core";
import { h, options } from "./dom.js";

// --- Pure helpers (unit-tested) -------------------------------------------------------

/** One item per line: `name | level | kind`. Level defaults to 0, kind to "other". */
export function parseGearLines(text: string, prefix: string): GearItem[] | string {
  const items: GearItem[] = [];
  for (const [i, raw] of text.split("\n").entries()) {
    const line = raw.trim();
    if (line === "") continue;
    const [name = "", level = "0", kind = "other"] = line.split("|").map((p) => p.trim());
    if (name === "") return `line ${String(i + 1)}: item needs a name`;
    const n = Number(level);
    if (!Number.isInteger(n) || n < 0 || n > 10) return `line ${String(i + 1)}: level must be 0–10`;
    if (kind !== "weapon" && kind !== "armour" && kind !== "other") return `line ${String(i + 1)}: kind must be weapon, armour or other`;
    items.push({ id: `${prefix}${String(items.length + 1)}`, name, level: n, kind });
  }
  return items;
}

export function gearToLines(items: readonly GearItem[]): string {
  return items.map((g) => `${g.name} | ${String(g.level)} | ${g.kind}`).join("\n");
}

export function parseList(text: string): string[] {
  return text.split("\n").map((l) => l.trim()).filter((l) => l !== "");
}

const MBD_LABELS: Record<Mbd, string> = {
  teamLeader: "Team Leader",
  equipmentOfficer: "Equipment Officer",
  happinessOfficer: "Happiness Officer",
  hygieneOfficer: "Hygiene Officer",
  loyaltyOfficer: "Loyalty Officer",
  mediaOfficer: "Media Officer",
};

// --- Form -------------------------------------------------------------------------------

const num = (name: string, value: number, min: number, max: number) =>
  h("input", { name, type: "number", value, min, max, step: 1, required: true });

/** The full Troubleshooter form. The GM may set any value (no derived fields to pin). */
export function characterForm(c: CharacterData | undefined, users: readonly BridgeUser[]): HTMLFormElement {
  const d = c ?? blankCharacter("");
  const players = users.filter((u) => !u.isGM);
  const ownerOptions: [string, string][] = [["", "— GM-controlled —"], ...players.map((u): [string, string] => [u.id, u.name])];
  if (d.owner !== undefined && !players.some((u) => u.id === d.owner)) ownerOptions.push([d.owner, `${d.owner} (not connected)`]);

  const statBlock = (stat: Stat) =>
    h(
      "fieldset",
      {},
      h("legend", {}, STAT_LABELS[stat], " ", num(`stat.${stat}`, d.stats[stat], -5, 5)),
      ...SKILLS_BY_STAT[stat].map((s: Skill) => h("label", { class: "row" }, SKILL_LABELS[s], num(`skill.${s}`, d.skills[s], -5, 5))),
    );

  return h(
    "form",
    { class: "character-form" },
    h(
      "div",
      { class: "grid" },
      h("label", {}, "First name", h("input", { name: "name", value: d.name, required: true, maxlength: 40 })),
      h("label", {}, "Clearance", h("select", { name: "clearance" }, ...options(CLEARANCES.map((x) => [x, x]), d.clearance))),
      h("label", {}, "Sector", h("input", { name: "sector", value: d.sector, pattern: "[A-Z]{3}", required: true })),
      h("label", {}, "Clone #", num("cloneNumber", d.cloneNumber, 1, 999)),
      h("label", {}, "Clones remaining", num("clonesRemaining", d.clonesRemaining, 0, 999)),
      h("label", {}, "Player", h("select", { name: "owner" }, ...options(ownerOptions, d.owner ?? ""))),
      h("label", {}, "MBD", h("select", { name: "mbd" }, ...options([["", "—"], ...MBDS.map((m): [string, string] => [m, MBD_LABELS[m]])], d.mbd ?? ""))),
      h("label", {}, "Moxie", num("moxie", d.moxie, 0, 8)),
      h("label", {}, "Treason Stars", num("treasonStars", d.treasonStars, 0, 5)),
      h("label", {}, "XP Points", num("xp", d.xp, -1_000_000, 1_000_000)),
    ),
    h("div", { class: "stats" }, ...STATS.map(statBlock)),
    h(
      "fieldset",
      { class: "wounds" },
      h("legend", {}, "Wounds"),
      ...WOUNDS.map((w: Wound) => h("label", { class: "inline" }, h("input", { type: "checkbox", name: `wound.${w}`, checked: d.wounds[w] }), w)),
    ),
    h(
      "div",
      { class: "grid" },
      h("label", {}, "Violence buttons (one per line)", h("textarea", { name: "violence", rows: 2 }, d.buttons.violence.join("\n"))),
      h("label", {}, "Treason buttons (one per line)", h("textarea", { name: "treason", rows: 2 }, d.buttons.treason.join("\n"))),
      h("label", {}, "Mission objective", h("textarea", { name: "missionObjective", rows: 2 }, d.missionObjective ?? "")),
      h("label", {}, "Assigned gear: name | level | weapon/armour/other", h("textarea", { name: "gear", rows: 3 }, gearToLines(d.gear))),
    ),
    h(
      "fieldset",
      { class: "secret" },
      h("legend", {}, "Secret side (owner + GM only)"),
      h(
        "div",
        { class: "grid" },
        h("label", {}, "Secret society", h("input", { name: "society", value: d.secret.society ?? "", maxlength: 500 })),
        h("label", {}, "Mutant power", h("input", { name: "mutantPower", value: d.secret.mutantPower ?? "", maxlength: 500 })),
        h("label", {}, "Secret objective", h("textarea", { name: "secretObjective", rows: 2 }, d.secret.secretObjective ?? "")),
        h("label", {}, "Treasonous gear: name | level | kind", h("textarea", { name: "treasonousGear", rows: 2 }, gearToLines(d.secret.treasonousGear))),
        h("label", {}, "Evidence (one per line)", h("textarea", { name: "evidence", rows: 2 }, d.secret.evidence.join("\n"))),
        h("label", {}, "Favours (one per line)", h("textarea", { name: "favours", rows: 2 }, d.secret.favours.join("\n"))),
      ),
    ),
    c ? h("label", {}, "Reason for change (optional, logged)", h("input", { name: "reason", maxlength: 300 })) : null,
  );
}

/** Read the form back. Returns an error message for bad gear lines; the engine validates the rest. */
export function readCharacterForm(form: HTMLFormElement): { data: CharacterData; reason?: string } | string {
  const f = new FormData(form);
  const str = (k: string) => {
    const v = f.get(k);
    return typeof v === "string" ? v : "";
  };
  const int = (k: string) => Number(str(k));
  const gear = parseGearLines(str("gear"), "g");
  if (typeof gear === "string") return `Assigned gear, ${gear}`;
  const treasonousGear = parseGearLines(str("treasonousGear"), "t");
  if (typeof treasonousGear === "string") return `Treasonous gear, ${treasonousGear}`;
  const opt = (k: string) => (str(k).trim() === "" ? undefined : str(k).trim());
  const owner = opt("owner");
  const mbd = opt("mbd") as Mbd | undefined;
  const missionObjective = opt("missionObjective");
  const society = opt("society");
  const mutantPower = opt("mutantPower");
  const secretObjective = opt("secretObjective");
  const reason = opt("reason");
  const data: CharacterData = {
    name: str("name").trim(),
    clearance: str("clearance") as CharacterData["clearance"],
    sector: str("sector").trim().toUpperCase(),
    cloneNumber: int("cloneNumber"),
    clonesRemaining: int("clonesRemaining"),
    stats: Object.fromEntries(STATS.map((s) => [s, int(`stat.${s}`)])) as Record<Stat, number>,
    skills: Object.fromEntries(STATS.flatMap((s) => SKILLS_BY_STAT[s]).map((s) => [s, int(`skill.${s}`)])) as Record<Skill, number>,
    moxie: int("moxie"),
    wounds: Object.fromEntries(WOUNDS.map((w) => [w, f.get(`wound.${w}`) !== null])) as Record<Wound, boolean>,
    treasonStars: int("treasonStars"),
    xp: int("xp"),
    buttons: { violence: parseList(str("violence")), treason: parseList(str("treason")) },
    gear,
    secret: {
      treasonousGear,
      evidence: parseList(str("evidence")),
      favours: parseList(str("favours")),
      ...(society !== undefined && { society }),
      ...(mutantPower !== undefined && { mutantPower }),
      ...(secretObjective !== undefined && { secretObjective }),
    },
    ...(owner !== undefined && { owner }),
    ...(mbd !== undefined && { mbd }),
    ...(missionObjective !== undefined && { missionObjective }),
  };
  return { data, ...(reason !== undefined && { reason }) };
}

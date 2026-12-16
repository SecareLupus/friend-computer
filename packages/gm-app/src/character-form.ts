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
  type Clearance,
  type GearItem,
  type Mbd,
  type Skill,
  type Stat,
  type Wound,
} from "@friend-computer/core";
import { cataloguePicker } from "./catalogue.js";
import { h, options } from "./dom.js";

// --- Pure helpers (unit-tested) -------------------------------------------------------

/**
 * One item per line: `name | level | kind | clearance | #catalogueId`; only the name is
 * required. Level defaults to 0, kind to "other". A weapon's attack type and the types an
 * armour stops ride on the kind: `weapon:laser`, `armour:laser,projectile`.
 */
export function parseGearLines(text: string, prefix: string): GearItem[] | string {
  const items: GearItem[] = [];
  for (const [i, raw] of text.split("\n").entries()) {
    const line = raw.trim();
    if (line === "") continue;
    const at = `line ${String(i + 1)}`;
    const [name = "", level = "0", kindSpec = "other", clearance = "", catalogue = ""] = line.split("|").map((p) => p.trim());
    if (name === "") return `${at}: item needs a name`;
    const n = Number(level === "" ? "0" : level);
    if (!Number.isInteger(n) || n < 0 || n > 20) return `${at}: level must be 0–20`;
    const [kind = "other", types = ""] = kindSpec.split(":").map((p) => p.trim());
    if (kind !== "weapon" && kind !== "armour" && kind !== "other") return `${at}: kind must be weapon, armour or other`;
    const typeList = types.split(",").map((t) => t.trim().toLowerCase()).filter((t) => t !== "");
    if (typeList.length > 0 && kind === "other") return `${at}: only weapons and armour take attack types`;
    if (kind === "weapon" && typeList.length > 1) return `${at}: a weapon has one attack type`;
    const cl = clearance.toLowerCase();
    if (cl !== "" && cl !== "treason" && !(CLEARANCES as readonly string[]).includes(cl)) return `${at}: unknown clearance ${clearance}`;
    if (catalogue !== "" && !/^#[A-Za-z0-9]+$/.test(catalogue)) return `${at}: catalogue reference looks like #laserPistol`;
    items.push({
      id: `${prefix}${String(items.length + 1)}`,
      name,
      level: n,
      kind,
      ...(kind === "weapon" && typeList[0] !== undefined && { damageType: typeList[0] }),
      ...(kind === "armour" && typeList.length > 0 && { protects: typeList }),
      ...(cl !== "" && { clearance: cl as Clearance | "treason" }),
      ...(catalogue !== "" && { catalogueId: catalogue.slice(1) }),
    });
  }
  return items;
}

export function gearToLines(items: readonly GearItem[]): string {
  return items
    .map((g) => {
      const types = g.damageType ?? g.protects?.join(",");
      const fields = [g.name, String(g.level), types ? `${g.kind}:${types}` : g.kind, g.clearance ?? "", g.catalogueId ? `#${g.catalogueId}` : ""];
      while (fields.length > 3 && fields.at(-1) === "") fields.pop();
      return fields.join(" | ");
    })
    .join("\n");
}

export function parseList(text: string): string[] {
  return text.split("\n").map((l) => l.trim()).filter((l) => l !== "");
}

export const MBD_LABELS: Record<Mbd, string> = {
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

/** A gear textarea with a catalogue picker under it. Kind may carry attack types: weapon:laser-red. */
function withPicker(label: string, textarea: HTMLTextAreaElement): HTMLElement {
  return h("label", { title: "kind may carry attack types: weapon:laser-red, armour:laser-red,physical" }, label, textarea, cataloguePicker(textarea));
}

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
      h("label", {}, "Service group", h("input", { name: "serviceGroup", value: d.serviceGroup ?? "", maxlength: 100, list: "service-groups" })),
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
      h("label", {}, "Public objectives (one per line)", h("textarea", { name: "objectives", rows: 3 }, (d.objectives ?? []).join("\n"))),
      withPicker("Assigned gear: name | level | kind | clearance | #catalogue", h("textarea", { name: "gear", rows: 3 }, gearToLines(d.gear))),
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
        h("label", {}, "Secret objectives (one per line)", h("textarea", { name: "secretObjectives", rows: 3 }, (d.secret.objectives ?? []).join("\n"))),
        withPicker("Treasonous gear: name | level | kind | clearance | #catalogue", h("textarea", { name: "treasonousGear", rows: 2 }, gearToLines(d.secret.treasonousGear))),
        h("label", {}, "Evidence (one per line)", h("textarea", { name: "evidence", rows: 2 }, d.secret.evidence.join("\n"))),
        h("label", {}, "Favours (one per line)", h("textarea", { name: "favours", rows: 2 }, d.secret.favours.join("\n"))),
      ),
    ),
    c ? h("label", {}, "Reason for change (optional, logged)", h("input", { name: "reason", maxlength: 300 })) : null,
  );
}

/** Read the form back. Returns an error message for bad gear lines; the engine validates the rest. */
export function readCharacterForm(form: HTMLFormElement, previous?: CharacterData): { data: CharacterData; reason?: string } | string {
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
  const serviceGroup = opt("serviceGroup");
  const society = opt("society");
  const mutantPower = opt("mutantPower");
  const objectives = parseList(str("objectives"));
  const secretObjectives = parseList(str("secretObjectives"));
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
      ...(secretObjectives.length > 0 && { objectives: secretObjectives }),
    },
    ...(owner !== undefined && { owner }),
    ...(mbd !== undefined && { mbd }),
    ...(serviceGroup !== undefined && { serviceGroup }),
    ...(objectives.length > 0 && { objectives }),
    // Not on the form; changed through their own actions.
    ...(previous?.losingIt !== undefined && { losingIt: previous.losingIt }),
    ...(previous?.throttled !== undefined && { throttled: previous.throttled }),
  };
  return { data, ...(reason !== undefined && { reason }) };
}

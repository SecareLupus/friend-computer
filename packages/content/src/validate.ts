import { CLEARANCES, SKILLS, STATS } from "@friend-computer/core";
import { ITEMS } from "./data/items.js";
import { MUTANT_POWERS } from "./data/mutant-powers.js";
import { SECRET_SOCIETIES } from "./data/secret-societies.js";
import { SERVICE_GROUPS } from "./data/service-groups.js";
import { ITEM_CATEGORIES } from "./types.js";
import type { CatalogueItem, MutantPower, SecretSociety, ServiceGroup } from "./types.js";

/** Counts the book states or lists. */
export const EXPECTED_COUNTS = {
  /** p16 and p84: "eight". */
  serviceGroups: 8,
  /** p22 table rows. */
  secretSocieties: 12,
  /** pp. 44–45 list. (The p23 creation table omits Levitation; treated as an oversight.) */
  mutantPowers: 16,
} as const;

/** Sanity bound for page references; the core rulebook is well under this. */
const MAX_PAGE = 200;
const MAX_SUMMARY = 120;
const ID = /^[a-z][A-Za-z0-9]*$/;
/** Levels run 0–10 in practice; the Tacnuke Grenade is printed as Lvl 18 (p42), so allow up to 20. */
const MAX_LEVEL = 20;

export interface ContentSet {
  readonly serviceGroups: readonly ServiceGroup[];
  readonly secretSocieties: readonly SecretSociety[];
  readonly mutantPowers: readonly MutantPower[];
  readonly items: readonly CatalogueItem[];
}

const BUNDLED: ContentSet = {
  serviceGroups: SERVICE_GROUPS,
  secretSocieties: SECRET_SOCIETIES,
  mutantPowers: MUTANT_POWERS,
  items: ITEMS,
};

/** Checks content data against the core model and the book's counts. Returns problems; empty means valid. */
export function validateContent(content: ContentSet = BUNDLED): string[] {
  const problems: string[] = [];
  const skills = new Set<string>(SKILLS);
  const stats = new Set<string>(STATS);

  const common = (table: string, records: readonly { id: string; name: string; pages: readonly number[] }[]): void => {
    const ids = new Set<string>();
    const names = new Set<string>();
    for (const r of records) {
      if (!ID.test(r.id)) problems.push(`${table}: id "${r.id}" is not camelCase`);
      if (ids.has(r.id)) problems.push(`${table}: duplicate id ${r.id}`);
      ids.add(r.id);
      if (r.name.trim() === "") problems.push(`${table}.${r.id}: empty name`);
      if (names.has(r.name)) problems.push(`${table}: duplicate name ${r.name}`);
      names.add(r.name);
      if (r.pages.length === 0) problems.push(`${table}.${r.id}: no page reference`);
      for (const p of r.pages) {
        if (!Number.isInteger(p) || p < 1 || p > MAX_PAGE) problems.push(`${table}.${r.id}: bad page ${String(p)}`);
      }
    }
  };
  const count = (table: string, actual: number, expected: number): void => {
    if (actual !== expected) problems.push(`${table}: expected ${String(expected)} records, found ${String(actual)}`);
  };
  const once = (what: string, list: readonly string[], expectedDistinct?: number): void => {
    const seen = new Set<string>();
    for (const s of list) {
      if (seen.has(s)) problems.push(`${what}: Skill ${s} appears more than once`);
      seen.add(s);
    }
    if (expectedDistinct !== undefined && seen.size !== expectedDistinct) {
      problems.push(`${what}: covers ${String(seen.size)} Skills, expected ${String(expectedDistinct)}`);
    }
  };
  const sentence = (where: string, text: string): void => {
    const t = text.trim();
    if (t === "") problems.push(`${where}: empty`);
    if (t.length > MAX_SUMMARY) problems.push(`${where}: longer than ${String(MAX_SUMMARY)} chars`);
    if ((t.match(/[.!?](\s|$)/g) ?? []).length > 1) problems.push(`${where}: must be one sentence`);
  };
  const skill = (where: string, s: string): void => {
    if (!skills.has(s)) problems.push(`${where}: unknown Skill ${s}`);
  };

  common("serviceGroups", content.serviceGroups);
  count("serviceGroups", content.serviceGroups.length, EXPECTED_COUNTS.serviceGroups);
  for (const g of content.serviceGroups) {
    if (!stats.has(g.stat)) problems.push(`serviceGroups.${g.id}: unknown Stat ${g.stat}`);
    if (g.minusSkills.length !== 2) problems.push(`serviceGroups.${g.id}: needs exactly two -1 Skills`);
    for (const s of g.minusSkills) skill(`serviceGroups.${g.id}`, s);
    if (g.minusSkills[0] === g.minusSkills[1]) problems.push(`serviceGroups.${g.id}: -1 Skills must differ`);
  }
  // The tables' design: across the 8 groups every Skill takes -1 exactly once.
  once("serviceGroups -1", content.serviceGroups.flatMap((g) => g.minusSkills), SKILLS.length);

  common("secretSocieties", content.secretSocieties);
  count("secretSocieties", content.secretSocieties.length, EXPECTED_COUNTS.secretSocieties);
  for (const s of content.secretSocieties) {
    skill(`secretSocieties.${s.id}`, s.plusSkill);
    skill(`secretSocieties.${s.id}`, s.minusSkill);
    if (s.plusSkill === s.minusSkill) problems.push(`secretSocieties.${s.id}: +2 and -2 Skills must differ`);
  }
  // Each Skill is a society's +2 at most once and its -2 at most once.
  once("secretSocieties +2", content.secretSocieties.map((s) => s.plusSkill));
  once("secretSocieties -2", content.secretSocieties.map((s) => s.minusSkill));

  common("mutantPowers", content.mutantPowers);
  count("mutantPowers", content.mutantPowers.length, EXPECTED_COUNTS.mutantPowers);
  for (const m of content.mutantPowers) {
    if ((m.draft as string) !== "ai") problems.push(`mutantPowers.${m.id}: AI-written summary must be marked draft "ai"`);
    sentence(`mutantPowers.${m.id}.summary`, m.summary);
  }

  common("items", content.items);
  const categories = new Set<string>(ITEM_CATEGORIES);
  const clearances = new Set<string>([...CLEARANCES, "treason"]);
  const weaponTypes = new Set<string>(content.items.flatMap((i) => (i.damageType === undefined ? [] : [i.damageType])));
  for (const i of content.items) {
    const where = `items.${i.id}`;
    if (!categories.has(i.category)) problems.push(`${where}: unknown category ${i.category}`);
    const kind = i.category === "armour" ? "armour" : i.category === "weapon" ? "weapon" : "other";
    if (i.kind !== kind) problems.push(`${where}: kind ${i.kind} does not match category ${i.category}`);
    if (!Number.isInteger(i.level) || i.level < 0 || i.level > MAX_LEVEL) problems.push(`${where}: bad level ${String(i.level)}`);
    if (!clearances.has(i.clearance)) problems.push(`${where}: unknown clearance ${i.clearance}`);
    if (i.damageType !== undefined && i.kind !== "weapon") problems.push(`${where}: only weapons have a damageType`);
    if (i.protects !== undefined) {
      if (i.kind !== "armour") problems.push(`${where}: only armour has protects`);
      if (i.protects.length === 0) problems.push(`${where}: empty protects (omit it to stop everything)`);
      for (const d of i.protects) {
        if (!weaponTypes.has(d)) problems.push(`${where}: protects against ${d}, which no weapon deals`);
      }
    }
    const effects = [
      ["successEffect", i.successEffect],
      ["treasonEffect", i.treasonEffect],
    ] as const;
    for (const [field, text] of effects) {
      if (text === undefined) continue;
      sentence(`${where}.${field}`, text);
      if (i.draft !== "ai") problems.push(`${where}: AI-written ${field} must be marked draft "ai"`);
    }
  }

  return problems;
}

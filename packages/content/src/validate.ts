import { SKILLS, STATS } from "@friend-computer/core";
import { MUTANT_POWERS } from "./data/mutant-powers.js";
import { SECRET_SOCIETIES } from "./data/secret-societies.js";
import { SERVICE_GROUPS } from "./data/service-groups.js";
import type { MutantPower, SecretSociety, ServiceGroup } from "./types.js";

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

export interface ContentSet {
  readonly serviceGroups: readonly ServiceGroup[];
  readonly secretSocieties: readonly SecretSociety[];
  readonly mutantPowers: readonly MutantPower[];
}

const BUNDLED: ContentSet = {
  serviceGroups: SERVICE_GROUPS,
  secretSocieties: SECRET_SOCIETIES,
  mutantPowers: MUTANT_POWERS,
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
    const summary = m.summary.trim();
    if (summary === "") problems.push(`mutantPowers.${m.id}: empty summary`);
    if (summary.length > MAX_SUMMARY) problems.push(`mutantPowers.${m.id}: summary longer than ${String(MAX_SUMMARY)} chars`);
    if ((summary.match(/[.!?](\s|$)/g) ?? []).length > 1) problems.push(`mutantPowers.${m.id}: summary must be one sentence`);
  }

  return problems;
}

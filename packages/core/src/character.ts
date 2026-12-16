import type { PlayerId } from "./types.js";

/**
 * The Troubleshooter. Core Rulebook pp. 15–17 (character sheet), 20–21 (creation),
 * 34 (wounds), 45 (flags). Names of Stats, Skills, clearances, duties and flags are game
 * terms (D18); no book text is reproduced.
 */

export type CharacterId = string;

export const STATS = ["brains", "chutzpah", "mechanics", "violence"] as const;
export type Stat = (typeof STATS)[number];

/** The 16 Skills, four per Stat, in character sheet order (p16–17). */
export const SKILLS_BY_STAT = {
  brains: ["alphaComplex", "bureaucracy", "psychology", "science"],
  chutzpah: ["bluff", "charm", "intimidate", "stealth"],
  mechanics: ["demolition", "engineer", "operate", "program"],
  violence: ["athletics", "guns", "melee", "throw"],
} as const satisfies Record<Stat, readonly string[]>;
export type Skill = (typeof SKILLS_BY_STAT)[Stat][number];
export const SKILLS: readonly Skill[] = STATS.flatMap((s) => SKILLS_BY_STAT[s]);

export function statOf(skill: Skill): Stat {
  for (const s of STATS) if ((SKILLS_BY_STAT[s] as readonly string[]).includes(skill)) return s;
  throw new RangeError(`unknown skill ${skill}`);
}

/** Display labels for game terms. */
export const STAT_LABELS: Record<Stat, string> = {
  brains: "Brains",
  chutzpah: "Chutzpah",
  mechanics: "Mechanics",
  violence: "Violence",
};
export const SKILL_LABELS: Record<Skill, string> = {
  alphaComplex: "Alpha Complex",
  bureaucracy: "Bureaucracy",
  psychology: "Psychology",
  science: "Science",
  bluff: "Bluff",
  charm: "Charm",
  intimidate: "Intimidate",
  stealth: "Stealth",
  demolition: "Demolition",
  engineer: "Engineer",
  operate: "Operate",
  program: "Program",
  athletics: "Athletics",
  guns: "Guns",
  melee: "Melee",
  throw: "Throw",
};

/** Lowest to highest (pp. 5, 61). */
export const CLEARANCES = ["infrared", "red", "orange", "yellow", "green", "blue", "indigo", "violet", "ultraviolet"] as const;
export type Clearance = (typeof CLEARANCES)[number];
/** Letter used in names; Infrareds get none (p15). */
export const CLEARANCE_LETTERS: Record<Clearance, string> = {
  infrared: "",
  red: "R",
  orange: "O",
  yellow: "Y",
  green: "G",
  blue: "B",
  indigo: "I",
  violet: "V",
  ultraviolet: "U",
};

/** Mandatory Bonus Duties (pp. 14–15). */
export const MBDS = [
  "teamLeader",
  "equipmentOfficer",
  "happinessOfficer",
  "hygieneOfficer",
  "loyaltyOfficer",
  "mediaOfficer",
] as const;
export type Mbd = (typeof MBDS)[number];

/** Wound boxes, least to most severe (p34). Penalty is to NODE. */
export const WOUNDS = ["hurt", "injured", "maimed", "dead"] as const;
export type Wound = (typeof WOUNDS)[number];
export const WOUND_PENALTY: Record<Exclude<Wound, "dead">, number> = { hurt: 1, injured: 2, maimed: 3 };

/** Flag names by Treason Star count (pp. 17, 45, 137). */
export const FLAGS = ["Loyal", "Greylisted", "Restricted", "Citizen-of-Interest", "Wanted", "Most Wanted"] as const;

export const MAX_MOXIE = 8;
export const RATING_MIN = -5;
export const RATING_MAX = 5;
/** Six clones per citizen (p35): the first is active, five remain. */
export const STARTING_CLONES_REMAINING = 5;

export interface GearItem {
  readonly id: string;
  readonly name: string;
  /** Dice added to a NODE (pp. 29, 37). Never negative. */
  readonly level: number;
  /** Armour removes successes from incoming hits instead of adding dice (p33). */
  readonly kind: "weapon" | "armour" | "other";
  /** Catalogue entry this item came from (content package), for effect text. */
  readonly catalogueId?: string;
  /** Weapons: the attack type armour is checked against. */
  readonly damageType?: string;
  /** Armour: attack types it stops. Absent means it stops everything. */
  readonly protects?: readonly string[];
  /** Lowest clearance allowed to carry it; "treason" = always illegal (pp. 17, 37). */
  readonly clearance?: Clearance | "treason";
}

/** The naughty side (p17). Only the owning player and the GM ever see it (D5). */
export interface SecretSide {
  readonly society?: string;
  /** Secret objectives: society missions, secret orders, things they shouldn't have or know. */
  readonly objectives?: readonly string[];
  readonly mutantPower?: string;
  readonly treasonousGear: readonly GearItem[];
  readonly evidence: readonly string[];
  readonly favours: readonly string[];
}

export interface Character {
  readonly id: CharacterId;
  /** Player who plays this Troubleshooter. Unowned characters are GM-controlled. */
  readonly owner?: PlayerId;
  /** First name, e.g. "Roy" in Roy-G-BIV-2. */
  readonly name: string;
  readonly clearance: Clearance;
  /** Decanting sector: three capital letters. */
  readonly sector: string;
  /** Identity: +1 per death, part of the name (D20). */
  readonly cloneNumber: number;
  /** Pool of clones left after the current one (D20). */
  readonly clonesRemaining: number;
  readonly mbd?: Mbd;
  /** Public (p20). Free text, so the GM can enter anything. */
  readonly serviceGroup?: string;
  readonly stats: Readonly<Record<Stat, number>>;
  readonly skills: Readonly<Record<Skill, number>>;
  readonly moxie: number;
  readonly wounds: Readonly<Record<Wound, boolean>>;
  readonly treasonStars: number;
  readonly xp: number;
  readonly buttons: { readonly violence: readonly string[]; readonly treason: readonly string[] };
  /** Public objectives, from the Computer, the briefing or the team's mission (D10). */
  readonly objectives?: readonly string[];
  /** Assigned equipment: legal, public. */
  readonly gear: readonly GearItem[];
  readonly secret: SecretSide;
  /** Losing It (pp. 30–31): the button the GM picked. Ends on death or at 1+ Moxie (D20). */
  readonly losingIt?: string;
  /** Coretech throttling corrections (p46): acts this many clearance groups lower. */
  readonly throttled?: number;
  /** Upgrade Points (p26): earned at debriefing; spent there when the GM allows upgrades. */
  readonly upgradePoints?: number;
  /** Clones bought with Upgrade Points: added to every fresh pack while upgrades are on. */
  readonly bonusClones?: number;
}

/** Everything except identity; what `createCharacter` and `updateCharacter` carry. */
export type CharacterData = Omit<Character, "id">;

/** "Roy-G-BIV-2". */
export function fullName(c: Pick<Character, "name" | "clearance" | "sector" | "cloneNumber">): string {
  const letter = CLEARANCE_LETTERS[c.clearance];
  return [c.name, letter, c.sector, String(c.cloneNumber)].filter((p) => p !== "").join("-");
}

export function flagName(treasonStars: number): string {
  return FLAGS[treasonStars] ?? "Unknown";
}

export function clearanceIndex(c: Clearance): number {
  return CLEARANCES.indexOf(c);
}

/**
 * Whether carrying an item is treason (pp. 17, 37): "treason" items always are; others when
 * above the carrier's clearance, unless the item was assigned (public gear).
 */
export function isIllegal(item: GearItem, carrier: Pick<Character, "clearance">, assigned: boolean): boolean {
  if (item.clearance === "treason") return true;
  if (assigned || item.clearance === undefined) return false;
  return clearanceIndex(item.clearance) > clearanceIndex(carrier.clearance);
}

/** NODE penalty from wounds. D20: only the worst checked wound counts. */
export function woundPenalty(wounds: Readonly<Record<Wound, boolean>>): number {
  if (wounds.maimed) return WOUND_PENALTY.maimed;
  if (wounds.injured) return WOUND_PENALTY.injured;
  if (wounds.hurt) return WOUND_PENALTY.hurt;
  return 0;
}

export function isDead(c: Pick<Character, "wounds">): boolean {
  return c.wounds.dead;
}

/** A blank Troubleshooter with the book's starting state (pp. 20–21, 35). */
export function blankCharacter(name: string): CharacterData {
  return {
    name,
    clearance: "red",
    sector: "AAA",
    cloneNumber: 1,
    clonesRemaining: STARTING_CLONES_REMAINING,
    stats: { brains: 0, chutzpah: 0, mechanics: 0, violence: 0 },
    skills: Object.fromEntries(SKILLS.map((s) => [s, s === "guns" ? 2 : 0])) as Record<Skill, number>,
    moxie: MAX_MOXIE,
    wounds: { hurt: false, injured: false, maimed: false, dead: false },
    treasonStars: 0,
    xp: 200,
    buttons: { violence: [], treason: [] },
    gear: [],
    secret: { treasonousGear: [], evidence: [], favours: [] },
  };
}

// ---------------------------------------------------------------------------
// Validation. Actions arrive from the network, so character data is checked in full.

const MAX_TEXT = 500;
const MAX_LIST = 50;

/** Returns the data as a CharacterData if valid, or an error message. */
export function validateCharacterData(input: unknown): CharacterData | string {
  if (!isRecord(input)) return "character must be an object";
  const c = input;
  const known = new Set([
    "owner", "name", "clearance", "sector", "cloneNumber", "clonesRemaining", "mbd", "stats", "skills", "moxie",
    "wounds", "treasonStars", "xp", "buttons", "objectives", "gear", "secret", "losingIt", "throttled", "serviceGroup", "upgradePoints", "bonusClones",
  ]);
  const unknown = Object.keys(c).find((k) => !known.has(k));
  if (unknown !== undefined) return `unknown character field: ${unknown}`;

  if (c.owner !== undefined && !isText(c.owner, 100)) return "owner must be a player id";
  if (!isText(c.name, 40) || c.name.trim() === "") return "name must be 1–40 characters";
  if (!(CLEARANCES as readonly unknown[]).includes(c.clearance)) return "invalid clearance";
  if (typeof c.sector !== "string" || !/^[A-Z]{3}$/.test(c.sector)) return "sector must be three capital letters";
  if (!isInt(c.cloneNumber, 1, 999)) return "cloneNumber must be an integer ≥ 1";
  if (!isInt(c.clonesRemaining, 0, 999)) return "clonesRemaining must be an integer ≥ 0";
  if (c.mbd !== undefined && !(MBDS as readonly unknown[]).includes(c.mbd)) return "invalid MBD";
  const stats = ratings(c.stats, STATS, "stats");
  if (typeof stats === "string") return stats;
  const skills = ratings(c.skills, SKILLS, "skills");
  if (typeof skills === "string") return skills;
  if (!isInt(c.moxie, 0, MAX_MOXIE)) return `moxie must be an integer in [0, ${String(MAX_MOXIE)}]`;
  if (!isRecord(c.wounds) || !WOUNDS.every((w) => typeof (c.wounds as Record<string, unknown>)[w] === "boolean")) {
    return "wounds must have a boolean for each box";
  }
  if (Object.keys(c.wounds).length !== WOUNDS.length) return "wounds has unknown boxes";
  if (!isInt(c.treasonStars, 0, FLAGS.length - 1)) return "treasonStars must be an integer in [0, 5]";
  if (!isInt(c.xp, -1_000_000, 1_000_000)) return "xp must be an integer";
  if (!isRecord(c.buttons) || !isTextList(c.buttons.violence) || !isTextList(c.buttons.treason)) {
    return "buttons must have violence and treason lists";
  }
  if (c.objectives !== undefined && !isTextList(c.objectives)) return "objectives must be a list of short texts";
  if (c.serviceGroup !== undefined && (!isText(c.serviceGroup, 100) || c.serviceGroup.trim() === "")) return "serviceGroup must be 1–100 characters";
  if (c.losingIt !== undefined && (!isText(c.losingIt, MAX_TEXT) || c.losingIt.trim() === "")) return "losingIt must name a button";
  if (c.throttled !== undefined && !isInt(c.throttled, 0, CLEARANCES.length)) return "throttled must be a small non-negative integer";
  if (c.upgradePoints !== undefined && !isInt(c.upgradePoints, 0, 1000)) return "upgradePoints must be a non-negative integer";
  if (c.bonusClones !== undefined && !isInt(c.bonusClones, 0, 100)) return "bonusClones must be a non-negative integer";
  const gear = gearList(c.gear, "gear");
  if (typeof gear === "string") return gear;
  if (!isRecord(c.secret)) return "secret must be an object";
  const s = c.secret;
  if (s.objectives !== undefined && !isTextList(s.objectives)) return "secret.objectives must be a list of short texts";
  for (const k of ["society", "mutantPower"] as const) {
    if (s[k] !== undefined && !isText(s[k], MAX_TEXT)) return `secret.${k} too long`;
  }
  const treasonousGear = gearList(s.treasonousGear, "secret.treasonousGear");
  if (typeof treasonousGear === "string") return treasonousGear;
  if (!isTextList(s.evidence) || !isTextList(s.favours)) return "secret.evidence and secret.favours must be lists";
  const secretKnown = new Set(["society", "objectives", "mutantPower", "treasonousGear", "evidence", "favours"]);
  const unknownSecret = Object.keys(s).find((k) => !secretKnown.has(k));
  if (unknownSecret !== undefined) return `unknown secret field: ${unknownSecret}`;
  return c as unknown as CharacterData;
}

function ratings(v: unknown, keys: readonly string[], what: string): string | undefined {
  if (!isRecord(v) || Object.keys(v).length !== keys.length) return `${what} must have exactly ${String(keys.length)} entries`;
  for (const k of keys) {
    if (!isInt(v[k], RATING_MIN, RATING_MAX)) return `${what}.${k} must be an integer in [${String(RATING_MIN)}, ${String(RATING_MAX)}]`;
  }
  return undefined;
}

function gearList(v: unknown, what: string): string | undefined {
  if (!Array.isArray(v) || v.length > MAX_LIST) return `${what} must be a list of at most ${String(MAX_LIST)} items`;
  const ids = new Set<string>();
  for (const g of v) {
    if (!isRecord(g) || !isText(g.id, 40) || !isText(g.name, 80) || g.name.trim() === "") return `${what}: each item needs an id and a name`;
    // 20, not 10: the Tacnuke Grenade is printed as Lvl 18 (p42).
    if (!isInt(g.level, 0, 20)) return `${what}: level must be an integer in [0, 20]`;
    if (g.kind !== "weapon" && g.kind !== "armour" && g.kind !== "other") return `${what}: kind must be weapon, armour or other`;
    if (g.catalogueId !== undefined && !isText(g.catalogueId, 60)) return `${what}: bad catalogueId`;
    if (g.damageType !== undefined && (!isText(g.damageType, 30) || g.damageType === "")) return `${what}: bad damageType`;
    if (g.protects !== undefined && !(Array.isArray(g.protects) && g.protects.length <= 10 && g.protects.every((t) => isText(t, 30) && t !== ""))) {
      return `${what}: protects must be a list of attack types`;
    }
    if (g.clearance !== undefined && g.clearance !== "treason" && !(CLEARANCES as readonly unknown[]).includes(g.clearance)) {
      return `${what}: bad clearance`;
    }
    const extra = Object.keys(g).find((k) => !GEAR_KEYS.has(k));
    if (extra !== undefined) return `${what}: unknown item field ${extra}`;
    if (ids.has(g.id)) return `${what}: duplicate item id ${g.id}`;
    ids.add(g.id);
  }
  return undefined;
}

const GEAR_KEYS = new Set(["id", "name", "level", "kind", "catalogueId", "damageType", "protects", "clearance"]);

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}
function isInt(v: unknown, min: number, max: number): v is number {
  return Number.isInteger(v) && (v as number) >= min && (v as number) <= max;
}
function isText(v: unknown, max: number): v is string {
  return typeof v === "string" && v.length <= max;
}
function isTextList(v: unknown): v is string[] {
  return Array.isArray(v) && v.length <= MAX_LIST && v.every((x) => isText(x, MAX_TEXT));
}

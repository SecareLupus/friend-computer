import type { Clearance, Skill, Stat } from "@friend-computer/core";

/**
 * Content record shapes (D18). Records hold game mechanics only: names, which Stat or Skill
 * changes and by how much, and what a power does. No book text is reproduced. Any prose field
 * written for this project carries `draft: "ai"` until a human rewrites it.
 *
 * Ids are camelCase, matching the Skill ids in core.
 */

/** CPU's Service Group Table (p22): +1 to one Stat and -1 to two Skills (creation step 13, p21). */
export interface ServiceGroup {
  readonly id: string;
  readonly name: string;
  /** Short name used in play, e.g. "PLC". */
  readonly abbreviation: string;
  /** The Stat that gets +1. */
  readonly stat: Stat;
  /** The two Skills that get -1. */
  readonly minusSkills: readonly [Skill, Skill];
  readonly pages: readonly number[];
}

/**
 * IntSec's Secret Society Table (p22). Each society gives +2 to exactly one Skill and -2 to exactly
 * one other; societies never touch Stats (creation step 14, p21). Hence single fields rather than lists.
 */
export interface SecretSociety {
  readonly id: string;
  readonly name: string;
  readonly plusSkill: Skill;
  readonly minusSkill: Skill;
  readonly pages: readonly number[];
}

/**
 * A mutant power (pp. 23, 42–45). All powers share one mechanic (p42): the player passes the GM
 * a note naming target, power and Moxie spent (1–5), announces a cover action, and the GM's cover
 * roll decides how well the power works.
 */
export interface MutantPower {
  readonly id: string;
  readonly name: string;
  /** One short mechanical sentence in our own words. */
  readonly summary: string;
  /** The summary is an AI draft and must be rewritten by a human before any public release. */
  readonly draft: "ai";
  readonly pages: readonly number[];
}

/** Modifier sizes from creation steps 13–14 (p21). */
export const SERVICE_GROUP_STAT_BONUS = 1;
export const SERVICE_GROUP_SKILL_PENALTY = -1;
export const SECRET_SOCIETY_SKILL_BONUS = 2;
export const SECRET_SOCIETY_SKILL_PENALTY = -2;

/**
 * The equipment list's section headings (pp. 38–42): Armour, Coretech Apps, Intel and Counterintel,
 * Malfeasance Control Devices (restraints), Miscellaneous Gear, Prescriptions (drugs) and Weapons.
 */
export const ITEM_CATEGORIES = ["weapon", "armour", "app", "intel", "restraint", "drug", "misc"] as const;
export type ItemCategory = (typeof ITEM_CATEGORIES)[number];

/**
 * Attack types armour checks against. The book draws three distinctions (pp. 38, 135): lasers,
 * graded by clearance colour because reflec stops only lasers of its own colour or lower;
 * physical (kinetic) attacks such as bullets, knives and truncheons, which kevlar stops; and
 * other energy attacks, which kevlar explicitly does not stop. "energy" is our label for
 * non-laser energy weapons (electricity, plasma); the book names no further types.
 */
export type DamageType = `laser-${Clearance}` | "physical" | "energy";

/**
 * A catalogue item (pp. 37–42). Level adds that many dice to the NODE (pp. 29, 37); armour instead
 * removes one incoming success per Level (pp. 33, 135). Items the book lists as a colour range
 * ("Red-Violet") are one record per colour, since clearance and laser strength differ per colour.
 */
export interface CatalogueItem {
  readonly id: string;
  readonly name: string;
  readonly category: ItemCategory;
  /** How core treats it in a roll: weapon/other add dice; armour removes incoming successes. */
  readonly kind: "weapon" | "armour" | "other";
  /** 0–10, except the Tacnuke Grenade, which the book prints as Lvl 18 (p42). */
  readonly level: number;
  /** Lowest clearance allowed to carry it; "treason" = always illegal (p37). No listed item is. */
  readonly clearance: Clearance | "treason";
  /** Weapons: the attack type armour checks against. Omitted for grenades that disable rather than wound. */
  readonly damageType?: DamageType;
  /** Armour: attack types it stops; omit if it stops everything. */
  readonly protects?: readonly DamageType[];
  /** One short mechanical sentence in our own words. */
  readonly successEffect?: string;
  /** One short mechanical sentence in our own words. */
  readonly treasonEffect?: string;
  /** Set whenever an effect text exists: AI draft, to be rewritten by a human before public release. */
  readonly draft?: "ai";
  readonly pages: readonly number[];
}

/** A button idea for random Troubleshooters (pp. 16, 24): an observable trigger. */
export interface ButtonIdea {
  readonly kind: "violence" | "treason";
  /** Our own words, one short sentence. */
  readonly text: string;
  readonly draft: "ai";
}

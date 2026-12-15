import type { Skill, Stat } from "@friend-computer/core";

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

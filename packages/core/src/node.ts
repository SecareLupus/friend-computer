import { RngCursor, type RngState } from "./rng.js";
import type { NodeRollResult } from "./types.js";

/** Largest |NODE| accepted. Guards against absurd pools; not a rules limit. */
export const MAX_NODE = 30;

/**
 * Most Treason Stars a citizen can have: 5 = Most Wanted. Core Rulebook pp. 45, 137.
 * The book gives Computer die ranges only up to 4 stars (Wanted).
 */
export const MAX_TREASON_STARS = 5;

/**
 * Score a NODE roll. Core Rulebook pp. 26–27, 45 (paraphrased):
 * - NODE dice succeed on 5–6. The Computer die succeeds on 5 or the Computer symbol (6).
 * - Negative NODE: every failed die (1–4), Computer die included, cancels one success.
 *   The book does not say what happens below zero; we floor at 0.
 * - The Computer's attention triggers on 6, widened by one face per Treason Star
 *   (Loyal 6, Greylisted 5–6, … Wanted 2–6). This never changes success counting.
 * - EXTRAPOLATION (not in the book): Most Wanted (5 stars) continues the pattern, so
 *   attention triggers on any face.
 */
export function scoreNodeRoll(
  node: number,
  dice: readonly number[],
  computerDie: number,
  treasonStars = 0,
): Pick<NodeRollResult, "successes" | "attentionThreshold" | "computerAttention"> {
  const all = [...dice, computerDie];
  const hits = all.filter((d) => d >= 5).length;
  const successes = node >= 0 ? hits : Math.max(0, hits - (all.length - hits));
  const attentionThreshold = 6 - treasonStars;
  return { successes, attentionThreshold, computerAttention: computerDie >= attentionThreshold };
}

/** Validate inputs and roll. Returns the result and the advanced RNG, or an error. */
export function rollNodeDice(
  rngState: RngState,
  node: number,
  treasonStars: number,
): { result: NodeRollResult; rng: RngState } | string {
  if (!Number.isInteger(node) || Math.abs(node) > MAX_NODE) {
    return `node must be an integer in [-${String(MAX_NODE)}, ${String(MAX_NODE)}]`;
  }
  if (!Number.isInteger(treasonStars) || treasonStars < 0 || treasonStars > MAX_TREASON_STARS) {
    return `treasonStars must be an integer in [0, ${String(MAX_TREASON_STARS)}]`;
  }
  const rng = new RngCursor(rngState);
  const dice = Array.from({ length: Math.abs(node) }, () => rng.die(6));
  const computerDie = rng.die(6);
  const result: NodeRollResult = {
    node,
    dice,
    computerDie,
    treasonStars,
    ...scoreNodeRoll(node, dice, computerDie, treasonStars),
  };
  return { result, rng: rng.state };
}

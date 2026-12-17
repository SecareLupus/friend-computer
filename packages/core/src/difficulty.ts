/** Difficulty help (M3, D24): the book's ladder and an even-odds suggestion. */

/** The book's ladder (p27). */
export const DIFFICULTY_LADDER: readonly (readonly [number, string])[] = [
  [1, "Easy"],
  [2, "Average"],
  [3, "Hard"],
  [4, "Very Hard"],
  [5, "No Seriously This Is Super Hard"],
];

/**
 * A Difficulty giving about even odds for this NODE: each die succeeds on a 5 or 6, so about
 * a third of the dice (NODE plus the Computer die) come up. Ours; the GM can change it.
 */
export function evenOdds(node: number): number {
  const dice = Math.max(0, node) + 1;
  return Math.min(5, Math.max(1, Math.round(dice / 3)));
}

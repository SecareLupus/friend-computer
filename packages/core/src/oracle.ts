import { RngCursor } from "./rng.js";
import type { GameState } from "./state.js";
import type { Action, ContentEventBody } from "./types.js";

/**
 * The oracle (M3, D24): a GM tool for open questions the GM would rather not decide alone
 * ("Is the door locked?"). The GM sets a likelihood; the answer is Yes or No, sometimes
 * "and…" (exceptionally so) or "but…" (only just). Ours, not the book's. GM-only: never
 * posted to players.
 */

export const LIKELIHOODS = ["certain", "likely", "even", "unlikely", "remote"] as const;
export type Likelihood = (typeof LIKELIHOODS)[number];
export const LIKELIHOOD_LABELS: Record<Likelihood, string> = {
  certain: "Almost certain",
  likely: "Likely",
  even: "Even odds",
  unlikely: "Unlikely",
  remote: "Remote",
};
const CHANCE: Record<Likelihood, number> = { certain: 90, likely: 70, even: 50, unlikely: 30, remote: 10 };

export type OracleAnswer = "Yes, and…" | "Yes" | "Yes, but…" | "No, but…" | "No" | "No, and…";

export interface OracleEntry {
  readonly question: string;
  readonly likelihood: Likelihood;
  readonly roll: number;
  readonly answer: OracleAnswer;
}

/** d100 against the chance: the outer fifth of each side is exceptional, the inner tenth is only just. */
export function oracleAnswer(roll: number, likelihood: Likelihood): OracleAnswer {
  const chance = CHANCE[likelihood];
  if (roll <= chance) {
    if (roll <= Math.ceil(chance / 5)) return "Yes, and…";
    if (roll > chance - Math.ceil(chance / 10)) return "Yes, but…";
    return "Yes";
  }
  const no = 100 - chance;
  if (roll > 100 - Math.ceil(no / 5)) return "No, and…";
  if (roll <= chance + Math.ceil(no / 10)) return "No, but…";
  return "No";
}

const MAX_ORACLE = 20;

export function applyOracleAction(state: GameState, action: Extract<Action, { type: "askOracle" }>): { state: GameState; content: readonly ContentEventBody[] } | string {
  if (action.by.kind !== "gm") return "the oracle is the GM's";
  if (!LIKELIHOODS.includes(action.likelihood)) return "unknown likelihood";
  const question = action.question.trim();
  if (question.length > 300) return "question too long";
  const rng = new RngCursor(state.rng);
  const roll = rng.int(1, 100);
  const entry: OracleEntry = { question, likelihood: action.likelihood, roll, answer: oracleAnswer(roll, action.likelihood) };
  return {
    state: { ...state, rng: rng.state, oracle: [...state.oracle, entry].slice(-MAX_ORACLE) },
    content: [{ type: "oracleAnswered", by: action.by, audience: { kind: "gm" }, entry }],
  };
}

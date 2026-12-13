import { RngCursor } from "./rng.js";
import type { GameState } from "./state.js";
import type { Action, Audience, GameEvent, Issuer, NodeRollResult, RequestedAudience } from "./types.js";

export type ApplyResult =
  | { readonly ok: true; readonly state: GameState; readonly events: readonly GameEvent[] }
  | { readonly ok: false; readonly error: string };

/** Largest |NODE| accepted. Guards against absurd pools; not a rules limit. */
export const MAX_NODE = 30;

/**
 * The only way to change game state (D3). Pure: does not mutate `state`, and the same
 * state + action always gives the same result. Invalid actions return `ok: false`
 * and leave state untouched.
 */
export function apply(state: GameState, action: Action): ApplyResult {
  switch (action.type) {
    case "rollNode":
      return rollNode(state, action);
  }
}

function resolveAudience(requested: RequestedAudience, by: Issuer): Audience | string {
  if ("excludeGm" in requested && requested.excludeGm === true && by.kind === "gm") {
    return "excludeGm is only valid on player-issued actions";
  }
  const exclusion = "excludeGm" in requested && requested.excludeGm === true ? { excludeGm: true as const } : {};
  switch (requested.kind) {
    case "gm":
      return { kind: "gm" };
    case "all":
      return { kind: "all", ...exclusion };
    case "players":
      if (requested.playerIds.length === 0) return "audience.playerIds must not be empty";
      return { kind: "players", playerIds: [...new Set(requested.playerIds)], ...exclusion };
    case "actor-only":
      return by.kind === "gm" ? { kind: "gm" } : { kind: "players", playerIds: [by.playerId], ...exclusion };
  }
}

/** Most Treason Stars with a defined Computer die range (Wanted). Core Rulebook p. 45. */
export const MAX_TREASON_STARS = 4;

/**
 * Score a NODE roll. Core Rulebook pp. 26–27, 45 (paraphrased):
 * - NODE dice succeed on 5–6. The Computer die succeeds on 5 or the Computer symbol (6).
 * - Negative NODE: every failed die (1–4), Computer die included, cancels one success.
 *   The book does not say what happens below zero; we floor at 0.
 * - The Computer's attention triggers on 6, widened by one face per Treason Star
 *   (Loyal 6, Greylisted 5–6, … Wanted 2–6). This never changes success counting.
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

function rollNode(state: GameState, action: Extract<Action, { type: "rollNode" }>): ApplyResult {
  if (!Number.isInteger(action.node) || Math.abs(action.node) > MAX_NODE) {
    return { ok: false, error: `node must be an integer in [-${String(MAX_NODE)}, ${String(MAX_NODE)}]` };
  }
  const treasonStars = action.treasonStars ?? 0;
  if (!Number.isInteger(treasonStars) || treasonStars < 0 || treasonStars > MAX_TREASON_STARS) {
    return { ok: false, error: `treasonStars must be an integer in [0, ${String(MAX_TREASON_STARS)}]` };
  }
  const audience = resolveAudience(action.audience, action.by);
  if (typeof audience === "string") return { ok: false, error: audience };

  const rng = new RngCursor(state.rng);
  const dice = Array.from({ length: Math.abs(action.node) }, () => rng.die(6));
  const computerDie = rng.die(6);
  const result: NodeRollResult = {
    node: action.node,
    dice,
    computerDie,
    treasonStars,
    ...scoreNodeRoll(action.node, dice, computerDie, treasonStars),
  };

  const event: GameEvent = {
    id: state.nextEventId,
    type: "nodeRolled",
    by: action.by,
    audience,
    ...(action.actorId !== undefined && { actorId: action.actorId }),
    ...(action.label !== undefined && { label: action.label }),
    result,
  };
  return { ok: true, state: { ...state, rng: rng.state, nextEventId: state.nextEventId + 1 }, events: [event] };
}

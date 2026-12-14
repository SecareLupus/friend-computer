import { describe, expect, it } from "vitest";
import { apply, createGameState, MAX_NODE, MAX_TREASON_STARS, scoreNodeRoll, type Action, type GameState } from "./index.js";

const gm = { kind: "gm" } as const;
const alice = { kind: "player", playerId: "alice" } as const;

function roll(overrides: Partial<Extract<Action, { type: "rollNode" }>> = {}): Action {
  // Pre-approved so these tests exercise rolling, not the gate (see gate.test.ts).
  return { type: "rollNode", by: gm, node: 4, audience: { kind: "all" }, preApproved: true, ...overrides };
}

function ok(state: GameState, action: Action) {
  const r = apply(state, action);
  if (!r.ok) throw new Error(r.error);
  return r;
}

/** Apply and return the single published nodeRolled event. */
function roll1(state: GameState, action: Action) {
  const r = ok(state, action);
  return { ...r, events: r.events.map((e) => {
    if (e.type !== "nodeRolled") throw new Error(`expected nodeRolled, got ${e.type}`);
    return e;
  }) };
}

describe("apply: rollNode", () => {
  it("is deterministic for the same state and action", () => {
    const s = createGameState("seed-1");
    expect(ok(s, roll())).toEqual(ok(s, roll()));
  });

  it("does not mutate the input state", () => {
    const s = createGameState("seed-1");
    const before = JSON.stringify(s);
    ok(s, roll());
    expect(JSON.stringify(s)).toBe(before);
  });

  it("advances the RNG and event id", () => {
    const s0 = createGameState("seed-1");
    const r1 = ok(s0, roll());
    const r2 = ok(r1.state, roll());
    expect(r1.events[0]!.id).toBe(1);
    expect(r2.events[0]!.id).toBe(2);
    expect(r2.state.rng).not.toEqual(r1.state.rng);
  });

  it("rolls |NODE| dice plus the Computer die", () => {
    const s = createGameState("seed-1");
    for (const node of [0, 3, -3, MAX_NODE]) {
      const { result } = roll1(s, roll({ node })).events[0]!;
      expect(result.dice).toHaveLength(Math.abs(node));
      expect(result.computerDie).toBeGreaterThanOrEqual(1);
      expect(result.computerDie).toBeLessThanOrEqual(6);
      expect(result.computerAttention).toBe(result.computerDie === 6);
      expect(result.successes).toBeGreaterThanOrEqual(0);
    }
  });

  it("scores rolls consistently with scoreNodeRoll", () => {
    for (let i = 0; i < 200; i++) {
      const s = createGameState(`count-${String(i)}`);
      for (const node of [5, -5]) {
        const { result } = roll1(s, roll({ node, treasonStars: i % 6 })).events[0]!;
        expect(result).toMatchObject(scoreNodeRoll(node, result.dice, result.computerDie, i % 6));
      }
    }
  });

  it("rejects invalid NODE values without changing state", () => {
    const s = createGameState("seed-1");
    for (const node of [1.5, MAX_NODE + 1, -MAX_NODE - 1, Number.NaN]) {
      const r = apply(s, roll({ node }));
      expect(r.ok).toBe(false);
    }
  });

  it("rejects invalid Treason Star counts", () => {
    const s = createGameState("seed-1");
    for (const treasonStars of [-1, 1.5, MAX_TREASON_STARS + 1]) {
      expect(apply(s, roll({ treasonStars })).ok).toBe(false);
    }
  });
});

describe("scoreNodeRoll (Core Rulebook pp. 26–27, 45)", () => {
  it("book example: NODE 4 rolls 2, 2, 3, 5 and Computer die 5 → 2 successes", () => {
    expect(scoreNodeRoll(4, [2, 2, 3, 5], 5).successes).toBe(2);
  });

  it("book example: NODE -2 rolls 3, 5 and Computer die 5 → 1 success", () => {
    expect(scoreNodeRoll(-2, [3, 5], 5).successes).toBe(1);
  });

  it("the Computer die alone counts on 5 or 6 (NODE 0)", () => {
    expect(scoreNodeRoll(0, [], 4).successes).toBe(0);
    expect(scoreNodeRoll(0, [], 5).successes).toBe(1);
    expect(scoreNodeRoll(0, [], 6).successes).toBe(1);
  });

  it("negative NODE floors at 0 successes", () => {
    expect(scoreNodeRoll(-3, [1, 1, 6], 2).successes).toBe(0);
  });

  it("Treason Stars widen attention but not success", () => {
    const cases: [number, number][] = [[0, 6], [1, 5], [2, 4], [3, 3], [4, 2], [5, 1]];
    for (const [stars, threshold] of cases) {
      const r = scoreNodeRoll(1, [1], threshold, stars);
      expect(r.attentionThreshold).toBe(threshold);
      expect(r.computerAttention).toBe(true);
      if (threshold > 1) expect(scoreNodeRoll(1, [1], threshold - 1, stars).computerAttention).toBe(false);
      expect(r.successes).toBe(threshold >= 5 ? 1 : 0);
    }
  });
});

describe("audience resolution", () => {
  const s = createGameState("aud");

  it("passes gm and all through", () => {
    expect(ok(s, roll({ audience: { kind: "gm" } })).events[0]!.audience).toEqual({ kind: "gm" });
    expect(ok(s, roll({ audience: { kind: "all" } })).events[0]!.audience).toEqual({ kind: "all" });
  });

  it("resolves actor-only to the issuing player", () => {
    const e = ok(s, roll({ by: alice, audience: { kind: "actor-only" } })).events[0]!;
    expect(e.audience).toEqual({ kind: "players", playerIds: ["alice"] });
  });

  it("resolves actor-only from the GM to gm", () => {
    expect(ok(s, roll({ audience: { kind: "actor-only" } })).events[0]!.audience).toEqual({ kind: "gm" });
  });

  it("dedupes player lists and rejects empty ones", () => {
    const e = ok(s, roll({ audience: { kind: "players", playerIds: ["bob", "bob", "cy"] } })).events[0]!;
    expect(e.audience).toEqual({ kind: "players", playerIds: ["bob", "cy"] });
    expect(apply(s, roll({ audience: { kind: "players", playerIds: [] } })).ok).toBe(false);
  });

  it("carries the GM-exclusion placeholder on player-issued actions", () => {
    const e = ok(s, roll({ by: alice, audience: { kind: "players", playerIds: ["bob"], excludeGm: true } })).events[0]!;
    expect(e.audience).toEqual({ kind: "players", playerIds: ["bob"], excludeGm: true });
    const self = ok(s, roll({ by: alice, audience: { kind: "actor-only", excludeGm: true } })).events[0]!;
    expect(self.audience).toEqual({ kind: "players", playerIds: ["alice"], excludeGm: true });
  });

  it("rejects GM exclusion on GM-issued actions", () => {
    expect(apply(s, roll({ audience: { kind: "all", excludeGm: true } })).ok).toBe(false);
  });
});

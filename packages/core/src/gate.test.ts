import { describe, expect, it } from "vitest";
import { apply, createGameState, type Action, type GameEvent, type GameState } from "./index.js";

const gm = { kind: "gm" } as const;
const alice = { kind: "player", playerId: "alice" } as const;

function ok(state: GameState, action: Action) {
  const r = apply(state, action);
  if (!r.ok) throw new Error(r.error);
  return r;
}

function rollBy(by: Action["by"], extra: Partial<Extract<Action, { type: "rollNode" }>> = {}): Action {
  return { type: "rollNode", by, node: 3, audience: { kind: "all" }, ...extra };
}

function only(events: readonly GameEvent[]): GameEvent {
  expect(events).toHaveLength(1);
  return events[0]!;
}

describe("approval gate (D7)", () => {
  const s0 = createGameState("gate");

  it("holds GM-issued content for players as a draft, notifying only the GM", () => {
    const r = ok(s0, rollBy(gm));
    const e = only(r.events);
    expect(e.type).toBe("draftCreated");
    expect(e.audience).toEqual({ kind: "gm" });
    expect(r.state.gate.drafts).toHaveLength(1);
  });

  it("publishes a draft on approval with the original roll", () => {
    const drafted = ok(s0, rollBy(gm));
    const created = only(drafted.events);
    if (created.type !== "draftCreated") throw new Error("expected draftCreated");
    const approved = ok(drafted.state, { type: "approveDraft", by: gm, draftId: created.draft.id });
    const e = only(approved.events);
    expect(e.type).toBe("nodeRolled");
    expect(e.audience).toEqual({ kind: "all" });
    if (e.type === "nodeRolled" && created.draft.event.type === "nodeRolled") {
      expect(e.result).toEqual(created.draft.event.result);
    }
    expect(approved.state.gate.drafts).toHaveLength(0);
  });

  it("assigns event ids in publication order", () => {
    const a = ok(s0, rollBy(gm));
    const b = ok(a.state, rollBy(gm));
    const [d1, d2] = b.state.gate.drafts;
    const p2 = ok(b.state, { type: "approveDraft", by: gm, draftId: d2!.id });
    const p1 = ok(p2.state, { type: "approveDraft", by: gm, draftId: d1!.id });
    expect(only(p1.events).id).toBeGreaterThan(only(p2.events).id);
  });

  it("discards a draft without publishing it", () => {
    const drafted = ok(s0, rollBy(gm));
    const draftId = drafted.state.gate.drafts[0]!.id;
    const r = ok(drafted.state, { type: "discardDraft", by: gm, draftId });
    expect(only(r.events)).toMatchObject({ type: "draftDiscarded", draftId, audience: { kind: "gm" } });
    expect(r.state.gate.drafts).toHaveLength(0);
    expect(apply(r.state, { type: "approveDraft", by: gm, draftId }).ok).toBe(false);
  });

  it("does not re-roll on discard: dice were fixed when drafted", () => {
    const drafted = ok(s0, rollBy(gm));
    const discarded = ok(drafted.state, { type: "discardDraft", by: gm, draftId: 1 });
    expect(discarded.state.rng).toEqual(drafted.state.rng);
    expect(discarded.state.rng).not.toEqual(s0.rng);
  });

  it("never gates player-issued actions", () => {
    expect(only(ok(s0, rollBy(alice)).events).type).toBe("nodeRolled");
  });

  it("never gates GM-only output", () => {
    expect(only(ok(s0, rollBy(gm, { audience: { kind: "gm" } })).events).type).toBe("nodeRolled");
  });

  it("skips the gate for pre-approved GM output", () => {
    expect(only(ok(s0, rollBy(gm, { preApproved: true })).events).type).toBe("nodeRolled");
  });

  it("applies and removes standing auto-publish rules", () => {
    const on = ok(s0, { type: "setAutoPublish", by: gm, eventType: "nodeRolled", enabled: true });
    expect(only(on.events)).toMatchObject({ type: "autoPublishChanged", audience: { kind: "gm" } });
    expect(only(ok(on.state, rollBy(gm)).events).type).toBe("nodeRolled");

    const again = ok(on.state, { type: "setAutoPublish", by: gm, eventType: "nodeRolled", enabled: true });
    expect(again.state.gate.autoPublish).toEqual(["nodeRolled"]);

    const off = ok(on.state, { type: "setAutoPublish", by: gm, eventType: "nodeRolled", enabled: false });
    expect(only(ok(off.state, rollBy(gm)).events).type).toBe("draftCreated");
  });

  it("rejects gate actions from players", () => {
    const drafted = ok(s0, rollBy(gm));
    for (const action of [
      { type: "approveDraft", by: alice, draftId: 1 },
      { type: "discardDraft", by: alice, draftId: 1 },
      { type: "setAutoPublish", by: alice, eventType: "nodeRolled", enabled: true },
    ] as const) {
      expect(apply(drafted.state, action).ok).toBe(false);
    }
  });

  it("rejects unknown draft ids", () => {
    expect(apply(s0, { type: "approveDraft", by: gm, draftId: 99 }).ok).toBe(false);
    expect(apply(s0, { type: "discardDraft", by: gm, draftId: 99 }).ok).toBe(false);
  });

  it("keeps state JSON-serialisable with drafts pending", () => {
    const drafted = ok(s0, rollBy(gm));
    const restored = JSON.parse(JSON.stringify(drafted.state)) as GameState;
    expect(ok(restored, { type: "approveDraft", by: gm, draftId: 1 })).toEqual(
      ok(drafted.state, { type: "approveDraft", by: gm, draftId: 1 }),
    );
  });
});

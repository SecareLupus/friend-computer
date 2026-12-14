import { describe, expect, it } from "vitest";
import { apply, createGameState, MAX_NOTE_LENGTH, type Action, type GameState } from "./index.js";

const gm = { kind: "gm" } as const;
const alice = { kind: "player", playerId: "alice" } as const;
const s0 = createGameState("notes");

function ok(state: GameState, action: Action) {
  const r = apply(state, action);
  if (!r.ok) throw new Error(r.error);
  return r;
}

const note = (by: Action["by"], to: string[], text = "Bob is a commie"): Action => ({ type: "sendNote", by, to, text });

describe("sendNote", () => {
  it("delivers a player's note to the recipients and the sender, ungated", () => {
    const [e] = ok(s0, note(alice, ["bob", "bob"])).events;
    expect(e).toMatchObject({
      type: "noteSent",
      by: alice,
      to: ["bob"],
      text: "Bob is a commie",
      audience: { kind: "players", playerIds: ["bob", "alice"] },
    });
  });

  it("gates GM notes unless pre-approved", () => {
    expect(ok(s0, note(gm, ["bob"])).events[0]!.type).toBe("draftCreated");
    const sent = ok(s0, { ...note(gm, ["bob"]), preApproved: true } as Action).events[0]!;
    expect(sent).toMatchObject({ type: "noteSent", audience: { kind: "players", playerIds: ["bob"] } });
  });

  it("trims text and rejects empty, oversized or recipient-less notes", () => {
    expect(ok(s0, note(alice, ["bob"], "  hi  ")).events[0]).toMatchObject({ text: "hi" });
    expect(apply(s0, note(alice, ["bob"], "   ")).ok).toBe(false);
    expect(apply(s0, note(alice, ["bob"], "x".repeat(MAX_NOTE_LENGTH + 1))).ok).toBe(false);
    expect(apply(s0, note(alice, [])).ok).toBe(false);
  });
});

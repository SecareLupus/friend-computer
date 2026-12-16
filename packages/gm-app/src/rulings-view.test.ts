import { describe, expect, it } from "vitest";
import { CONSEQUENCES, CONSEQUENCES_DRAFT } from "@friend-computer/content";
import { apply, blankCharacter, createGameState, type GameEvent } from "@friend-computer/core";
import { consequenceAction, evenOdds, failures, noteFailures, suggested } from "./rulings-view.js";

describe("rulings help (D24)", () => {
  it("even odds: about a third of the dice, Easy to NSTISH", () => {
    expect([-2, 0, 1, 2, 4, 7, 20].map(evenOdds)).toEqual([1, 1, 1, 1, 2, 3, 5]);
  });

  it("every consequence with an effect applies through the engine; the table is an AI draft", () => {
    expect(CONSEQUENCES_DRAFT).toBe("ai");
    let s = createGameState("c");
    const r0 = apply(s, { type: "createCharacter", by: { kind: "gm" }, data: blankCharacter("Ann") });
    if (!r0.ok) throw new Error(r0.error);
    s = r0.state;
    for (const c of CONSEQUENCES) {
      const a = consequenceAction(c, "c1", "test");
      if (!a) continue;
      const r = apply(s, a);
      expect(r.ok, `${c.id}: ${r.ok ? "" : r.error}`).toBe(true);
    }
  });

  it("suggests as many rows as successes were missing, the same every time", () => {
    expect(suggested(4, 2).size).toBe(2);
    expect([...suggested(4, 2)]).toEqual([...suggested(4, 2)]);
    expect(suggested(1, 99).size).toBe(CONSEQUENCES.length);
  });

  it("notes failed rolls once, with how many successes were missing", () => {
    const roll = { id: 7, characterId: "c1", action: "Sneak", outcome: { margin: -2 } };
    const e = { id: 1, type: "rollUpdated", change: "closeMoxie", by: { kind: "gm" }, audience: { kind: "gm" }, roll } as unknown as GameEvent;
    noteFailures([e, e]);
    expect(failures.filter((f) => f.rollId === 7)).toEqual([{ rollId: 7, characterId: "c1", action: "Sneak", missing: 2 }]);
  });
});

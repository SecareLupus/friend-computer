import { describe, expect, it } from "vitest";
import { apply, blankCharacter, createGameState, type GameState } from "@friend-computer/core";
import { PERFECT_EDITION_MISSIONS } from "@friend-computer/content";
import { generateAction } from "./mission-view.js";

describe("Mission panel", () => {
  it("sends each character's society and service group as content ids, and the engine accepts them", () => {
    let s: GameState = createGameState("m");
    for (const data of [
      { ...blankCharacter("Ann"), serviceGroup: "Research & Design", secret: { society: "PURGE", treasonousGear: [], evidence: [], favours: [] } },
      { ...blankCharacter("Ben"), serviceGroup: "Research & Design" },
      blankCharacter("Cal"),
    ]) {
      const r = apply(s, { type: "createCharacter", by: { kind: "gm" }, data });
      if (!r.ok) throw new Error(r.error);
      s = r.state;
    }
    const action = generateAction(s, false);
    if (action.type !== "generateMission") throw new Error("wrong action");
    expect(action.keys).toEqual({ c1: { society: "purge", group: "rnd" }, c2: { group: "rnd" }, c3: {} });
    const loaded = apply(s, { type: "setMissionPack", by: { kind: "gm" }, pack: PERFECT_EDITION_MISSIONS });
    if (!loaded.ok) throw new Error(loaded.error);
    const r = apply(loaded.state, action);
    expect(r.ok).toBe(true);
  });
});

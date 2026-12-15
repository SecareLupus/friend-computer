import { describe, expect, it } from "vitest";
import { apply, blankCharacter, createGameState, MBDS } from "@friend-computer/core";
import { parseRoster, randomDuties, randomTables, rosterOf } from "./run-view.js";

describe("Mission panel helpers", () => {
  it("random tables from content are accepted by the engine", () => {
    const r = apply(createGameState("x"), { type: "createRandomCharacters", by: { kind: "gm" }, owners: ["p1", "p2", null], style: "draft", tables: randomTables() });
    if (!r.ok) throw new Error(r.error);
    expect(Object.values(r.state.characters).map((c) => c.owner)).toEqual(["p1", "p2", undefined]);
  });

  it("hands out the six duties without repeats until there are more than six people", () => {
    const six = Object.values(randomDuties(["a", "b", "c", "d", "e", "f"]));
    expect([...six].sort()).toEqual([...MBDS].sort());
    expect(Object.keys(randomDuties(["a", "b", "c", "d", "e", "f", "g"]))).toHaveLength(7);
  });

  it("rosters round-trip; owners not in this game become GM-controlled", () => {
    let s = createGameState("r");
    for (const data of [{ ...blankCharacter("Ann"), owner: "p1" }, { ...blankCharacter("Ben"), owner: "gone" }]) {
      const r = apply(s, { type: "createCharacter", by: { kind: "gm" }, data });
      if (!r.ok) throw new Error(r.error);
      s = r.state;
    }
    const parsed = parseRoster(JSON.stringify(rosterOf(s)), ["p1"]);
    if (typeof parsed === "string") throw new Error(parsed);
    expect(parsed.map((c) => c.owner)).toEqual(["p1", undefined]);
    expect(parseRoster("{}", [])).toContain("not a Friend Computer roster");
    expect(parseRoster("nope", [])).toContain("JSON");
  });
});

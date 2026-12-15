import { describe, expect, it } from "vitest";
import { blankCharacter } from "@friend-computer/core";
import { characterStatus, parseNpcLines } from "./play-view.js";

describe("GM play helpers", () => {
  it("parses NPC lines: name | clearance", () => {
    expect(parseNpcLines("Scrubot | red\n\nBoss | BLUE")).toEqual([
      { name: "Scrubot", clearance: "red" },
      { name: "Boss", clearance: "blue" },
    ]);
    expect(parseNpcLines("Bot")).toEqual([{ name: "Bot", clearance: "red" }]);
    expect(parseNpcLines("Bot | plaid")).toContain("unknown clearance");
    expect(parseNpcLines("| red")).toContain("needs a name");
  });

  it("summarises status, including Losing It and dead-dead", () => {
    const c = { ...blankCharacter("Ann"), id: "c1" };
    expect(characterStatus(c)).toContain("Fine · Moxie 8 · 0★ Loyal");
    expect(characterStatus({ ...c, moxie: 0, losingIt: "crowds" })).toContain("LOSING IT: crowds");
    expect(characterStatus({ ...c, wounds: { ...c.wounds, hurt: true, maimed: true } })).toContain("−3 NODE");
    expect(characterStatus({ ...c, clonesRemaining: 0, wounds: { ...c.wounds, dead: true } })).toContain("DEAD-DEAD");
  });
});

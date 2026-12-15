import { describe, expect, it } from "vitest";
import {
  blankCharacter,
  flagName,
  fullName,
  SKILLS,
  statOf,
  validateCharacterData,
  woundPenalty,
  type CharacterData,
} from "./character.js";
import { apply } from "./engine.js";
import { createGameState, migrateState, SCHEMA_VERSION } from "./state.js";

const gm = { kind: "gm" } as const;
const alice = { kind: "player", playerId: "alice" } as const;

describe("character model", () => {
  it("has 16 Skills, four per Stat", () => {
    expect(SKILLS).toHaveLength(16);
    expect(statOf("guns")).toBe("violence");
    expect(statOf("alphaComplex")).toBe("brains");
    expect(statOf("program")).toBe("mechanics");
    expect(statOf("stealth")).toBe("chutzpah");
  });

  it("builds names with the clearance letter; Infrareds get none", () => {
    expect(fullName({ name: "Roy", clearance: "green", sector: "BIV", cloneNumber: 2 })).toBe("Roy-G-BIV-2");
    expect(fullName({ name: "Bob", clearance: "infrared", sector: "QQQ", cloneNumber: 1 })).toBe("Bob-QQQ-1");
  });

  it("applies only the worst wound (D20)", () => {
    const w = { hurt: true, injured: true, maimed: false, dead: false };
    expect(woundPenalty(w)).toBe(2);
    expect(woundPenalty({ ...w, maimed: true })).toBe(3);
    expect(woundPenalty({ hurt: false, injured: false, maimed: false, dead: false })).toBe(0);
  });

  it("names flags by star count", () => {
    expect(flagName(0)).toBe("Loyal");
    expect(flagName(4)).toBe("Wanted");
    expect(flagName(5)).toBe("Most Wanted");
  });

  it("starts with the book's starting state", () => {
    const c = blankCharacter("Ann");
    expect(c.moxie).toBe(8);
    expect(c.xp).toBe(200);
    expect(c.cloneNumber).toBe(1);
    expect(c.clonesRemaining).toBe(5);
    expect(c.skills.guns).toBe(2);
    expect(validateCharacterData(c)).toEqual(c);
  });
});

describe("character validation", () => {
  const ok = blankCharacter("Ann");
  const bad = (patch: Record<string, unknown>) => validateCharacterData({ ...ok, ...patch });

  it.each([
    [{ name: "" }, "name"],
    [{ clearance: "plaid" }, "clearance"],
    [{ sector: "ab" }, "sector"],
    [{ cloneNumber: 0 }, "cloneNumber"],
    [{ moxie: 9 }, "moxie"],
    [{ treasonStars: 6 }, "treasonStars"],
    [{ stats: { ...ok.stats, brains: 6 } }, "stats.brains"],
    [{ skills: { ...ok.skills, guns: -6 } }, "skills.guns"],
    [{ skills: { guns: 1 } }, "skills"],
    [{ mbd: "captain" }, "MBD"],
    [{ wounds: { hurt: "yes", injured: false, maimed: false, dead: false } }, "wounds"],
    [{ gear: [{ id: "a", name: "Laser", level: -1, kind: "weapon" }] }, "level"],
    [{ gear: [{ id: "a", name: "Laser", level: 1, kind: "weapon" }, { id: "a", name: "Gun", level: 1, kind: "weapon" }] }, "duplicate"],
    [{ secret: { ...ok.secret, plans: "x" } }, "secret field"],
    [{ hacked: true }, "unknown character field"],
  ])("rejects %j", (patch, message) => {
    const r = bad(patch);
    expect(typeof r).toBe("string");
    expect(r as string).toContain(message);
  });
});

describe("character actions", () => {
  const data: CharacterData = { ...blankCharacter("Ann"), owner: "alice" };

  it("creates, updates and deletes; GM only", () => {
    const s0 = createGameState("c");
    expect(apply(s0, { type: "createCharacter", by: alice, data })).toEqual({ ok: false, error: "only the GM can create characters" });

    const r1 = apply(s0, { type: "createCharacter", by: gm, data });
    if (!r1.ok) throw new Error(r1.error);
    expect(r1.state.characters.c1?.name).toBe("Ann");
    expect(r1.events[0]).toMatchObject({ type: "characterChanged", change: "created", audience: { kind: "gm" } });

    const r2 = apply(r1.state, { type: "updateCharacter", by: gm, characterId: "c1", data: { ...data, moxie: 3 }, reason: "stress" });
    if (!r2.ok) throw new Error(r2.error);
    expect(r2.state.characters.c1?.moxie).toBe(3);
    expect(r2.events[0]).toMatchObject({ change: "updated", reason: "stress" });

    const r3 = apply(r2.state, { type: "deleteCharacter", by: gm, characterId: "c1" });
    if (!r3.ok) throw new Error(r3.error);
    expect(r3.state.characters).toEqual({});
    expect(r3.state.nextCharacterId).toBe(2);
  });

  it("rejects invalid data and unknown ids", () => {
    const s0 = createGameState("c");
    expect(apply(s0, { type: "createCharacter", by: gm, data: { ...data, moxie: 12 } }).ok).toBe(false);
    expect(apply(s0, { type: "updateCharacter", by: gm, characterId: "c9", data }).ok).toBe(false);
    expect(apply(s0, { type: "deleteCharacter", by: gm, characterId: "c9" }).ok).toBe(false);
  });

  it("rejects unknown action types instead of crashing", () => {
    const r = apply(createGameState("c"), { type: "launchNukes", by: gm } as never);
    expect(r).toEqual({ ok: false, error: "unknown action type launchNukes" });
  });
});

describe("state migration", () => {
  it("upgrades M0 saves", () => {
    const v1 = { schemaVersion: 1, rng: [1, 2, 3, 4], nextEventId: 7, gate: { drafts: [], nextDraftId: 1, autoPublish: [] } };
    const s = migrateState(v1);
    expect(s).toMatchObject({ schemaVersion: SCHEMA_VERSION, nextEventId: 7, characters: {}, rolls: [], nextRollId: 1 });
  });

  it("passes current saves through and refuses newer or broken ones", () => {
    const now = createGameState("m");
    expect(migrateState(now)).toEqual(now);
    expect(migrateState({ ...now, schemaVersion: 99 })).toContain("newer version");
    expect(migrateState({})).toContain("schemaVersion");
    expect(migrateState(null)).toContain("not an object");
  });
});

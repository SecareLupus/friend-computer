import { describe, expect, it } from "vitest";
import { SKILLS, type Skill } from "./character.js";
import { currentPicker, draftDone, finishedCharacter, missingFor, receiverSkill, type CreationState, type CreationTables } from "./creation.js";
import { apply } from "./engine.js";
import { projectForPlayer } from "./project.js";
import { createGameState, type GameState } from "./state.js";
import type { Action } from "./types.js";

const gm = { kind: "gm" } as const;
const as = (playerId: string) => ({ kind: "player", playerId }) as const;

const tables: CreationTables = {
  serviceGroups: [{ id: "armedForces", name: "Armed Forces", stat: "violence", minusSkills: ["science", "stealth"] }],
  societies: [{ id: "purge", name: "PURGE", plusSkill: "demolition", minusSkill: "stealth" }],
  powers: [{ id: "charm", name: "Clone Empathy" }],
  startingGear: [{ id: "g1", name: "Red Laser Pistol", level: 0, kind: "weapon" }],
};

function run(state: GameState, ...actions: Action[]): GameState {
  let s = state;
  for (const a of actions) {
    const r = apply(s, a);
    if (!r.ok) throw new Error(`${a.type}: ${r.error}`);
    s = r.state;
  }
  return s;
}
const err = (s: GameState, a: Action) => {
  const r = apply(s, a);
  return r.ok ? undefined : r.error;
};
const start = (mode: "draft" | "free", players = ["a", "b", "c"]) =>
  run(createGameState("cr"), { type: "startCreation", by: gm, mode, tables, seats: players.map((p, i) => ({ playerId: p, sector: ["ZAP", "BOO", "QUX"][i] ?? "AAA" })) });

describe("receiverSkill (p21 box)", () => {
  it("takes the next unrated Skill down the list, wrapping Violence → Brains", () => {
    expect(receiverSkill({ guns: 2 }, "bluff")).toBe("bluff");
    expect(receiverSkill({ guns: 2, bluff: 3 }, "bluff")).toBe("charm");
    expect(receiverSkill({ guns: 2, throw: 1 }, "throw")).toBe("alphaComplex"); // last Skill wraps to the first
    expect(receiverSkill(Object.fromEntries(SKILLS.map((s) => [s, 1])), "bluff")).toBeUndefined();
  });
});

describe("Skill draft (p20)", () => {
  it("runs five rounds; start seat moves clockwise; each seat ends with +1…+5, −1…−5 and Guns +2", () => {
    let s = start("draft");
    const order: string[] = [];
    for (let i = 0; i < 15; i++) {
      const c = s.creation!;
      const seat = c.seats[currentPicker(c)!]!;
      order.push(seat.playerId);
      const skill = SKILLS.find((k) => seat.skills[k] === undefined)!;
      s = run(s, { type: "draftSkill", by: as(seat.playerId), skill });
    }
    expect(order).toEqual(["a", "b", "c", "b", "c", "a", "c", "a", "b", "a", "b", "c", "b", "c", "a"]);
    expect(draftDone(s.creation!)).toBe(true);
    for (const seat of s.creation!.seats) {
      const values = Object.values(seat.skills).sort((x, y) => (x ?? 0) - (y ?? 0));
      expect(values).toEqual([-5, -4, -3, -2, -1, 1, 2, 2, 3, 4, 5]);
    }
  });

  it("only the picker (or the GM) picks, and only an unrated Skill", () => {
    const s = start("draft");
    expect(err(s, { type: "draftSkill", by: as("b"), skill: "bluff" })).toContain("not your pick");
    expect(err(s, { type: "draftSkill", by: as("a"), skill: "guns" })).toContain("haven't rated");
    const after = run(s, { type: "draftSkill", by: gm, skill: "bluff" });
    expect(after.creation!.seats[0]!.skills.bluff).toBe(1);
    expect(after.creation!.seats[1]!.skills.bluff).toBe(-1);
  });

  it("a lone player drafts against themself", () => {
    let s = start("draft", ["a"]);
    s = run(s, { type: "draftSkill", by: as("a"), skill: "bluff" });
    expect(s.creation!.seats[0]!.skills).toMatchObject({ bluff: 1, charm: -1 });
  });
});

describe("non-competitive option (p21)", () => {
  const ratings: Partial<Record<Skill, number>> = { science: 5, bluff: 4, charm: 3, engineer: 2, melee: 1, stealth: -1, operate: -2, program: -3, throw: -4, athletics: -5 };

  it("accepts one of each value on ten Skills, never Guns", () => {
    const s = start("free");
    expect(err(s, { type: "setFreeSkills", by: as("a"), playerId: "a", ratings: { ...ratings, athletics: -4 } })).toContain("once");
    expect(err(s, { type: "setFreeSkills", by: as("a"), playerId: "a", ratings: { ...ratings, athletics: undefined, guns: -5 } as never })).toBeDefined();
    expect(err(s, { type: "setFreeSkills", by: as("b"), playerId: "a", ratings })).toContain("own");
    expect(run(s, { type: "setFreeSkills", by: as("a"), playerId: "a", ratings }).creation!.seats[0]!.skills).toMatchObject({ guns: 2, science: 5 });
  });

  it("finishes into a full character: Stats counted before modifiers, then group and society, capped at ±5", () => {
    let s = start("free", ["a"]);
    s = run(
      s,
      { type: "setFreeSkills", by: as("a"), playerId: "a", ratings: { ...Object.fromEntries(Object.entries(ratings).filter(([k]) => k !== "science")), demolition: 5 } },
    );
    expect(err(s, { type: "finishCreation", by: gm })).toContain("still needs");
    s = run(s, {
      type: "setCreationDetails",
      by: as("a"),
      playerId: "a",
      name: "Ann",
      serviceGroupId: "armedForces",
      societyId: "purge",
      powerId: "charm",
      violenceButton: "being shushed",
      treasonButton: "paperwork",
    });
    expect(missingFor(s.creation!, s.creation!.seats[0]!)).toEqual([]);
    const data = finishedCharacter(s.creation!, s.creation!.seats[0]!);
    if (typeof data === "string") throw new Error(data);
    // Positive before modifiers: brains 0 (science unrated), chutzpah 2 (bluff, charm), mechanics 2 (demolition, engineer),
    // violence 2 (guns, melee) + 1 from Armed Forces.
    expect(data.stats).toEqual({ brains: 0, chutzpah: 2, mechanics: 2, violence: 3 });
    expect(data.skills).toMatchObject({ demolition: 5, stealth: -4, science: -1, guns: 2 });
    expect(data).toMatchObject({ owner: "a", name: "Ann", sector: "ZAP", serviceGroup: "Armed Forces", moxie: 8, xp: 200, cloneNumber: 1 });
    expect(data.secret).toMatchObject({ society: "PURGE", mutantPower: "Clone Empathy" });
    expect(data.gear).toEqual(tables.startingGear);
    const done = run(s, { type: "finishCreation", by: gm });
    expect(done.creation).toBeUndefined();
    expect(done.characters.c1?.name).toBe("Ann");
  });
});

describe("creation privacy and permissions", () => {
  it("others see a seat without society or power", () => {
    const s = run(start("draft"), { type: "setCreationDetails", by: as("a"), playerId: "a", societyId: "purge", powerId: "charm", name: "Ann" });
    const forB = projectForPlayer(s, "b").creation!;
    expect(forB.seats[0]).not.toHaveProperty("societyId");
    expect(forB.seats[0]).toMatchObject({ name: "Ann" });
    expect(projectForPlayer(s, "a").creation!.seats[0]).toMatchObject({ societyId: "purge" });
  });

  it("detail events are GM-only and carry no picks", () => {
    const r = apply(start("draft"), { type: "setCreationDetails", by: as("a"), playerId: "a", societyId: "purge" });
    if (!r.ok) throw new Error(r.error);
    expect(r.events[0]).toEqual({ type: "creationUpdated", id: expect.any(Number), by: as("a"), audience: { kind: "gm" }, change: "details", playerId: "a" });
  });

  it("validates", () => {
    const s = start("draft");
    expect(err(s, { type: "setCreationDetails", by: as("b"), playerId: "a", name: "X" })).toContain("own");
    expect(err(s, { type: "setCreationDetails", by: as("a"), playerId: "a", societyId: "illuminati" })).toContain("unknown");
    expect(err(s, { type: "setCreationDetails", by: as("a"), playerId: "a", sector: "ABC" })).toContain("GM");
    expect(err(s, { type: "setCreationDetails", by: as("a"), playerId: "a", name: "R2-D2" })).toContain("letters");
    expect(err(s, { type: "startCreation", by: gm, mode: "draft", tables, seats: [] })).toContain("already");
    expect(err(createGameState("x"), { type: "startCreation", by: gm, mode: "draft", tables, seats: [{ playerId: "a", sector: "ab" }] })).toContain("sector");
    expect(run(s, { type: "cancelCreation", by: gm }).creation).toBeUndefined();
  });
});

// Keep the type import used.
export type _C = CreationState;

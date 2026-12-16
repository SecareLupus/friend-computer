import { describe, expect, it } from "vitest";
import { blankCharacter, SKILLS, SKILLS_BY_STAT, STATS } from "./character.js";
import { apply } from "./engine.js";
import { randomTeam, type RandomTables } from "./random.js";
import { RngCursor, seedRng } from "./rng.js";
import { createGameState, type GameState } from "./state.js";
import type { Action } from "./types.js";

const gm = { kind: "gm" } as const;
const tables: RandomTables = {
  serviceGroups: [
    { id: "plc", name: "PLC", stat: "chutzpah", minusSkills: ["program", "melee"] },
    { id: "cpu", name: "CPU", stat: "brains", minusSkills: ["guns", "operate"] },
  ],
  societies: [{ id: "purge", name: "PURGE", plusSkill: "demolition", minusSkill: "stealth" }],
  powers: [{ id: "tk", name: "Telekinesis" }],
  startingGear: [{ id: "g1", name: "Red Laser Pistol", level: 0, kind: "weapon" }],
  names: ["Ann", "Ben", "Cal", "Dot"],
  violenceButtons: ["Queues."],
  treasonButtons: ["Unlocked doors."],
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

describe("random Troubleshooters", () => {
  it("drafts a team: each has +1…+5, −1…−5 and Guns +2 before modifiers, and Stats from positives", () => {
    const team = randomTeam(new RngCursor(seedRng("t")), { ...tables, serviceGroups: [tables.serviceGroups[0]!] , societies: [{ id: "x", name: "X", plusSkill: "guns", minusSkill: "guns" }] }, ["a", "b", "c"], "draft");
    expect(team.map((c) => c.owner)).toEqual(["a", "b", "c"]);
    expect(new Set(team.map((c) => c.name)).size).toBe(3);
    for (const c of team) {
      // Undo the PLC modifiers (society X nets zero on Guns) to see the drafted ratings.
      const raw = { ...c.skills, program: c.skills.program + 1, melee: c.skills.melee + 1 };
      const rated = SKILLS.map((s) => raw[s]).filter((v) => v !== 0).sort((x, y) => x - y);
      expect(rated).toEqual([-5, -4, -3, -2, -1, 1, 2, 2, 3, 4, 5].filter((v) => v !== 0));
      for (const st of STATS) {
        const positive = SKILLS_BY_STAT[st].filter((s) => raw[s] > 0).length;
        expect(c.stats[st]).toBe(st === "chutzpah" ? positive + 1 : positive);
      }
      expect(c.secret).toMatchObject({ society: "X", mutantPower: "Telekinesis" });
      expect(c.buttons).toEqual({ violence: ["Queues."], treason: ["Unlocked doors."] });
    }
  });

  it("is reproducible from the seed; GM-controlled characters have no owner", () => {
    const a = randomTeam(new RngCursor(seedRng("s")), tables, [undefined, "p"], "spread");
    const b = randomTeam(new RngCursor(seedRng("s")), tables, [undefined, "p"], "spread");
    expect(a).toEqual(b);
    expect(a[0]).not.toHaveProperty("owner");
  });

  it("through the engine: uses and advances the game RNG; clones follow the mission setting", () => {
    const s0 = run(createGameState("g"), { type: "setClonesPerMission", by: gm, clones: 3 });
    const s = run(s0, { type: "createRandomCharacters", by: gm, owners: ["p1", null], style: "draft", tables });
    expect(Object.keys(s.characters)).toEqual(["c1", "c2"]);
    expect(s.characters.c1).toMatchObject({ owner: "p1", clonesRemaining: 2 });
    expect(s.rng).not.toEqual(s0.rng);
    expect(err(s0, { type: "createRandomCharacters", by: { kind: "player", playerId: "p1" }, owners: ["p1"], style: "draft", tables })).toContain("GM");
    expect(err(s0, { type: "createRandomCharacters", by: gm, owners: ["p1", "p1"], style: "draft", tables })).toContain("one character");
    expect(err(s0, { type: "createRandomCharacters", by: gm, owners: ["p1"], style: "draft", tables: { ...tables, names: [] } })).toContain("tables");
  });
});

describe("runs (D22)", () => {
  it("moves between phases freely, skipping and going back", () => {
    let s = createGameState("r");
    expect(s.run).toEqual({ number: 1, phase: "alert", clonesPerMission: 6, carryXp: false, upgrades: false });
    s = run(s, { type: "setRunPhase", by: gm, phase: "mission" }, { type: "setRunPhase", by: gm, phase: "briefing" });
    expect(s.run.phase).toBe("briefing");
    expect(err(s, { type: "setRunPhase", by: { kind: "player", playerId: "p" }, phase: "mission" })).toContain("GM");
  });

  it("the next mission resets per-run state, keeps the character and gear (p110)", () => {
    const ann = {
      ...blankCharacter("Ann"),
      owner: "p",
      cloneNumber: 4,
      clonesRemaining: 1,
      moxie: 2,
      treasonStars: 3,
      xp: 450,
      mbd: "teamLeader" as const,
      objectives: ["Find the thing"],
      wounds: { hurt: true, injured: false, maimed: false, dead: false },
      gear: [{ id: "g1", name: "Laser", level: 1, kind: "weapon" as const }],
      secret: { society: "PURGE", objectives: ["Blow it up"], treasonousGear: [], evidence: [], favours: ["a spare laser"] },
    };
    const s0 = run(createGameState("n"), { type: "createCharacter", by: gm, data: ann }, { type: "startCombat", by: gm, combatants: [{ characterId: "c1" }] });
    // Without the meta-layer XP goes back to its start.
    expect(run(s0, { type: "startNextRun", by: gm }).characters.c1?.xp).toBe(200);
    const s = run(s0, { type: "setMetaOptions", by: gm, carryXp: true }, { type: "startNextRun", by: gm });
    expect(s.run).toMatchObject({ number: 2, phase: "alert" });
    expect(s.combat).toBeUndefined();
    const c = s.characters.c1!;
    expect(c).toMatchObject({ cloneNumber: 1, clonesRemaining: 5, moxie: 8, treasonStars: 0, xp: 450, wounds: { hurt: false } });
    expect(c).not.toHaveProperty("mbd");
    expect(c).not.toHaveProperty("objectives");
    expect(c.secret).toEqual({ society: "PURGE", treasonousGear: [], evidence: [], favours: ["a spare laser"] });
    expect(c.gear).toHaveLength(1);
  });

  it("assigns and clears Mandatory Bonus Duties", () => {
    let s = run(createGameState("m"), { type: "createCharacter", by: gm, data: blankCharacter("Ann") });
    s = run(s, { type: "assignMbds", by: gm, assignments: { c1: "hygieneOfficer" } });
    expect(s.characters.c1!.mbd).toBe("hygieneOfficer");
    expect(run(s, { type: "assignMbds", by: gm, assignments: { c1: null } }).characters.c1).not.toHaveProperty("mbd");
    expect(err(s, { type: "assignMbds", by: gm, assignments: { c1: "chef" as never } })).toContain("unknown duty");
  });
});

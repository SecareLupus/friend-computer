import { describe, expect, it } from "vitest";
import { blankCharacter, type CharacterData } from "./character.js";
import { leaders } from "./debrief.js";
import { apply } from "./engine.js";
import { projectForPlayer } from "./project.js";
import { createGameState, type GameState } from "./state.js";
import type { Action } from "./types.js";

const gm = { kind: "gm" } as const;
const p = (playerId: string) => ({ kind: "player", playerId }) as const;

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

const make = (name: string, owner: string, extra: Partial<CharacterData> = {}): CharacterData => ({
  ...blankCharacter(name),
  owner,
  moxie: 5,
  treasonStars: 1,
  secret: { treasonousGear: [], evidence: [], favours: [], objectives: ["Steal the crate", "Frame Ben"] },
  ...extra,
});

function setup(): GameState {
  return run(
    createGameState("debrief"),
    { type: "createCharacter", by: gm, data: make("Ann", "p1") },
    { type: "createCharacter", by: gm, data: make("Ben", "p2") },
    { type: "createCharacter", by: gm, data: make("Cal", "p3", { wounds: { hurt: false, injured: false, maimed: false, dead: true }, clonesRemaining: 0 }) },
    { type: "setRunPhase", by: gm, phase: "debriefing" },
  );
}

describe("debriefing (pp. 13, 26)", () => {
  it("players vote for someone else, once each; the GM sees the tally", () => {
    let s = setup();
    expect(err(s, { type: "castVote", by: p("p1"), characterId: "c1" })).toContain("other than yourself");
    expect(err(s, { type: "castVote", by: p("stranger"), characterId: "c1" })).toContain("Troubleshooters");
    s = run(s, { type: "castVote", by: p("p1"), characterId: "c2" }, { type: "castVote", by: p("p3"), characterId: "c1" }, { type: "castVote", by: p("p2"), characterId: "c1" });
    s = run(s, { type: "castVote", by: p("p3"), characterId: "c2" }); // changes their mind
    expect(leaders(s.debrief!)).toEqual(["c2"]);
    expect(projectForPlayer(s, "p1").debrief).toEqual({ voting: true, myVote: "c2", finished: false, upgrades: false });
    expect(JSON.stringify(projectForPlayer(s, "p1"))).not.toContain("votes");
  });

  it("mission met, objectives scored, Weekcycle: rewards, penalties, UP; dead-dead get no UP", () => {
    let s = setup();
    expect(err(s, { type: "finishDebrief", by: gm, winners: [] })).toContain("mission objective");
    s = run(
      s,
      { type: "scoreDebrief", by: gm, missionMet: true, scores: { "c1:0": { score: "met" }, "c1:1": { score: "failed" }, "c2:0": { score: "failed", penalty: "clone" } } },
      { type: "finishDebrief", by: gm, winners: ["c1"] },
    );
    const [ann, ben, cal] = ["c1", "c2", "c3"].map((id) => s.characters[id]!);
    // Ann: +200 −100 (objectives) +200 (Weekcycle) XP; Moxie 5 +2 −2 +2; flags 1 −1; +1 clone; UP: reached +1, mission +1, Weekcycle +1.
    expect(ann).toMatchObject({ xp: 500, moxie: 7, treasonStars: 0, clonesRemaining: 6, upgradePoints: 3 });
    // Ben: shot for his failed objective: next clone, flags cleared; UP 2.
    expect(ben).toMatchObject({ xp: 200, cloneNumber: 2, clonesRemaining: 4, moxie: 4, treasonStars: 0, upgradePoints: 2 });
    expect(cal?.upgradePoints).toBeUndefined();
    expect(s.history[0]).toMatchObject({ run: 1, missionMet: true });
    expect(s.history[0]?.entries.map((e) => [e.up, e.weekcycle, e.deadDead])).toEqual([[3, true, false], [2, false, false], [0, false, true]]);
    expect(err(s, { type: "castVote", by: p("p1"), characterId: "c2" })).toContain("over");
  });

  it("mission failed: everyone fined and flagged (p13)", () => {
    const s = run(setup(), { type: "scoreDebrief", by: gm, missionMet: false }, { type: "finishDebrief", by: gm, winners: [] });
    expect(s.characters.c1).toMatchObject({ xp: 100, treasonStars: 2, upgradePoints: 1 });
  });

  it("UP are spent only in debriefing, after it finishes, with upgrades on; costs and caps (p26)", () => {
    let s = run(setup(), { type: "scoreDebrief", by: gm, missionMet: true }, { type: "finishDebrief", by: gm, winners: ["c1"] });
    const buyClone: Action = { type: "spendUpgrade", by: p("p1"), characterId: "c1", buy: { kind: "clone" } };
    expect(err(s, buyClone)).toContain("upgrades are off");
    s = run(s, { type: "setMetaOptions", by: gm, upgrades: true });
    expect(err(s, { ...buyClone, by: p("p2") })).toContain("your own");
    s = run(s, buyClone, { type: "spendUpgrade", by: p("p1"), characterId: "c1", buy: { kind: "skill", skill: "guns" } });
    expect(s.characters.c1).toMatchObject({ upgradePoints: 1, bonusClones: 1, clonesRemaining: 7 });
    expect(s.characters.c1?.skills.guns).toBe(3);
    expect(err(s, { type: "spendUpgrade", by: p("p1"), characterId: "c1", buy: { kind: "stat", stat: "brains" } })).toContain("needs 3 UP");
    // The next mission keeps UP and bought clones with upgrades on.
    const next = run(s, { type: "startNextRun", by: gm });
    expect(next.characters.c1).toMatchObject({ upgradePoints: 1, bonusClones: 1, clonesRemaining: 6, xp: 200 });
    expect(next.debrief).toBeUndefined();
    expect(err(next, { ...buyClone })).toContain("only during debriefing");
  });
});

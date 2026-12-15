import { describe, expect, it } from "vitest";
import { blankCharacter, type CharacterData } from "./character.js";
import { apply } from "./engine.js";
import { projectForPlayer, projectMirror, projectPublic } from "./project.js";
import { diceSuccesses, flipDice, outcomeOf, redactRoll, rollNode, type RolledDice, type RollSession } from "./roll.js";
import { createGameState, type GameState } from "./state.js";
import type { Action, GameEvent } from "./types.js";

const gm = { kind: "gm" } as const;
const alice = { kind: "player", playerId: "alice" } as const;
const bob = { kind: "player", playerId: "bob" } as const;

const ann: CharacterData = {
  ...blankCharacter("Ann"),
  owner: "alice",
  stats: { brains: 1, chutzpah: 2, mechanics: 0, violence: 3 },
  gear: [
    { id: "laser", name: "Red laser pistol", level: 1, kind: "weapon" },
    { id: "reflec", name: "Red reflec", level: 1, kind: "armour" },
  ],
  secret: { society: "Romantics", treasonousGear: [{ id: "cone", name: "Ice cream cone", level: 2, kind: "other" }], evidence: [], favours: [] },
};
const ben: CharacterData = { ...blankCharacter("Ben"), owner: "bob", secret: { society: "Commies", treasonousGear: [], evidence: [], favours: [] } };

function run(state: GameState, ...actions: Action[]): { state: GameState; events: GameEvent[] } {
  let s = state;
  const events: GameEvent[] = [];
  for (const a of actions) {
    const r = apply(s, a);
    if (!r.ok) throw new Error(`${a.type}: ${r.error}`);
    s = r.state;
    events.push(...r.events);
  }
  return { state: s, events };
}

function setup(seed = "roll"): GameState {
  return run(
    createGameState(seed),
    { type: "createCharacter", by: gm, data: ann },
    { type: "createCharacter", by: gm, data: ben },
  ).state;
}

const request = (over: Partial<Extract<Action, { type: "requestRoll" }>> = {}): Action => ({
  type: "requestRoll",
  by: gm,
  characterId: "c1",
  action: "Shoot the scrubot",
  stat: "violence",
  skill: "guns",
  secret: false,
  difficulty: 2,
  ...over,
});

const dice = (node: number, faces: number[], flipped?: boolean[]): RolledDice => ({
  node,
  faces,
  flipped: flipped ?? faces.map(() => false),
  treasonStars: 0,
  attentionThreshold: 6,
  computerAttention: false,
});

describe("roll scoring", () => {
  it("counts 5–6 on every die, Computer die included (p27)", () => {
    expect(diceSuccesses(dice(4, [2, 2, 3, 5, 5]))).toBe(2);
  });

  it("negative NODE: each failure cancels a success, floor 0 (p27)", () => {
    expect(diceSuccesses(dice(-2, [3, 5, 5]))).toBe(1);
    expect(diceSuccesses(dice(-2, [1, 2, 6]))).toBe(0);
  });

  it("applies success modifiers and armour after the dice (D20), floor 0", () => {
    const d = dice(3, [5, 6, 1, 2]);
    expect(outcomeOf({ difficulty: 2, armour: 0, successModifier: 0 }, d)).toEqual({ diceSuccesses: 2, net: 2, succeeded: true, margin: 0 });
    expect(outcomeOf({ difficulty: 2, armour: 1, successModifier: 0 }, d)).toMatchObject({ net: 1, succeeded: false, margin: -1 });
    expect(outcomeOf({ difficulty: 1, armour: 5, successModifier: 1 }, d)).toMatchObject({ net: 0, margin: -1 });
  });

  it("flips dice: help turns failures into successes, hinder the reverse", () => {
    const d = dice(3, [5, 1, 2, 6]);
    const helped = flipDice(d, 5, "help");
    expect(helped.flipped).toBe(2);
    expect(diceSuccesses(helped.dice)).toBe(4);
    const hindered = flipDice(helped.dice, 1, "hinder");
    expect(hindered.flipped).toBe(1);
    expect(diceSuccesses(hindered.dice)).toBe(3);
  });

  it("builds NODE from Stat + Skill + gear − worst wound − situational", () => {
    const c = { ...ann, id: "c1", wounds: { hurt: true, injured: true, maimed: false, dead: false } };
    const laser = ann.gear.slice(0, 1);
    expect(rollNode(c, { stat: "violence", skill: "guns", secret: false }, laser, 1)).toBe(3 + 2 + 1 - 2 - 1);
  });
});

describe("negotiated roll (D17)", () => {
  it("runs request → accept → gear → dice → Moxie in order → close", () => {
    let s = setup();
    s = run(s, request({ targetId: "c2", armour: 1 })).state;
    const roll0 = s.rolls[0]!;
    expect(roll0).toMatchObject({ phase: "requested", moxieOrder: ["c1", "c2"] });

    s = run(s, { type: "acceptRoll", by: alice, rollId: 1 }).state;
    expect(s.rolls[0]!.phase).toBe("agreed");

    const rolled = run(s, { type: "declareGear", by: alice, rollId: 1, gearIds: ["laser", "cone"] });
    s = rolled.state;
    const r = s.rolls[0]!;
    expect(r.phase).toBe("moxie");
    expect(r.dice!.node).toBe(3 + 2 + 1 + 2);
    expect(r.dice!.faces).toHaveLength(9);
    expect(r.outcome).toEqual(outcomeOf(r, r.dice!));

    // Target may not jump the queue; roller first (D20).
    expect(apply(s, { type: "spendMoxie", by: bob, rollId: 1, characterId: "c2", count: 1, direction: "hinder" })).toMatchObject({
      ok: false,
      error: "it is Ann's turn to spend Moxie",
    });
    s = run(s, { type: "passMoxie", by: alice, rollId: 1, characterId: "c1" }).state;
    const before = s.characters.c2!.moxie;
    s = run(s, { type: "spendMoxie", by: bob, rollId: 1, characterId: "c2", count: 2, direction: "hinder" }).state;
    const spent = s.rolls[0]!.spends[0]!.spent;
    expect(s.characters.c2!.moxie).toBe(before - spent);
    expect(s.rolls[0]!.moxieTurn).toBe(2);

    // After the queue, anyone may spend until the GM closes; passing is meaningless.
    expect(apply(s, { type: "passMoxie", by: alice, rollId: 1, characterId: "c1" }).ok).toBe(false);
    s = run(s, { type: "spendMoxie", by: alice, rollId: 1, characterId: "c1", count: 1, direction: "help" }).state;

    const closed = run(s, { type: "closeMoxie", by: gm, rollId: 1 });
    expect(closed.state.rolls).toEqual([]);
    const last = closed.events.at(-1)!;
    expect(last).toMatchObject({ type: "rollUpdated", change: "closeMoxie", audience: { kind: "all" }, roll: { phase: "resolved" } });
  });

  it("is deterministic: the same seed and actions give the same dice", () => {
    const go = () => run(setup("same"), request(), { type: "acceptRoll", by: alice, rollId: 1 }, { type: "declareGear", by: alice, rollId: 1, gearIds: [] });
    expect(go().state.rolls[0]!.dice).toEqual(go().state.rolls[0]!.dice);
  });

  it("handles a counter-proposal; the GM may accept it and raise the DIFF", () => {
    let s = run(setup(), request()).state;
    s = run(s, { type: "counterRoll", by: alice, rollId: 1, stat: "chutzpah", skill: "intimidate", secret: false, reason: "I yell at it" }).state;
    expect(s.rolls[0]).toMatchObject({ phase: "countered", counter: { skill: "intimidate", reason: "I yell at it" } });
    s = run(s, { type: "answerCounter", by: gm, rollId: 1, accept: true, difficulty: 3 }).state;
    expect(s.rolls[0]).toMatchObject({ phase: "agreed", terms: { stat: "chutzpah", skill: "intimidate" }, difficulty: 3 });
  });

  it("keeps the GM's terms when the counter is rejected", () => {
    let s = run(setup(), request()).state;
    s = run(s, { type: "counterRoll", by: alice, rollId: 1, stat: "brains", skill: "science", secret: false, reason: "physics" }).state;
    s = run(s, { type: "answerCounter", by: gm, rollId: 1, accept: false }).state;
    expect(s.rolls[0]).toMatchObject({ phase: "agreed", terms: { stat: "violence", skill: "guns" }, difficulty: 2 });
  });

  it("enforces who may act at each step", () => {
    const s = run(setup(), request()).state;
    expect(apply(s, { type: "acceptRoll", by: bob, rollId: 1 }).ok).toBe(false);
    expect(apply(s, request()).ok).toBe(false); // one roll per character at a time
    expect(apply(s, { ...request(), by: alice } as Action).ok).toBe(false);
    expect(apply(s, { type: "answerCounter", by: gm, rollId: 1, accept: true }).ok).toBe(false); // nothing to answer
    expect(apply(s, { type: "declareGear", by: alice, rollId: 1, gearIds: [] }).ok).toBe(false); // not agreed yet
    expect(apply(s, { type: "closeMoxie", by: gm, rollId: 1 }).ok).toBe(false);
    expect(apply(s, { type: "cancelRoll", by: alice, rollId: 1 }).ok).toBe(false);
    expect(apply(s, { type: "deleteCharacter", by: gm, characterId: "c1" }).ok).toBe(false);
  });

  it("rejects armour as dice, unknown gear, and overspending", () => {
    let s = run(setup(), request(), { type: "acceptRoll", by: alice, rollId: 1 }).state;
    expect(apply(s, { type: "declareGear", by: alice, rollId: 1, gearIds: ["reflec"] })).toMatchObject({ ok: false });
    expect(apply(s, { type: "declareGear", by: alice, rollId: 1, gearIds: ["bazooka"] })).toMatchObject({ ok: false });
    s = run(s, { type: "declareGear", by: alice, rollId: 1, gearIds: [] }).state;
    expect(apply(s, { type: "spendMoxie", by: alice, rollId: 1, characterId: "c1", count: 6, direction: "help" }).ok).toBe(false);
    expect(apply(s, { type: "spendMoxie", by: alice, rollId: 1, characterId: "c2", count: 1, direction: "help" }).ok).toBe(false);
  });

  it("spends everything committed, even past the dice available (D20 ruling)", () => {
    let s = run(setup(), request(), { type: "acceptRoll", by: alice, rollId: 1 }, { type: "declareGear", by: alice, rollId: 1, gearIds: [] }).state;
    const failing = s.rolls[0]!.dice!.faces.filter((f) => f < 5).length;
    s = run(s, { type: "spendMoxie", by: alice, rollId: 1, characterId: "c1", count: 5, direction: "help" }).state;
    expect(s.characters.c1!.moxie).toBe(8 - 5);
    expect(s.rolls[0]!.spends[0]!.spent).toBe(5);
    expect(s.rolls[0]!.dice!.flipped.filter(Boolean)).toHaveLength(Math.min(5, failing));
  });

  it("cancels at any unfinished step", () => {
    const { state, events } = run(setup(), request(), { type: "cancelRoll", by: gm, rollId: 1 });
    expect(state.rolls).toEqual([]);
    expect(events.at(-1)).toMatchObject({ change: "cancelRoll", roll: { phase: "cancelled" } });
  });
});

describe("secret rolls (D17)", () => {
  it("hides dice, DIFF and margin from the player, and only she hears about it", () => {
    let s = run(setup(), request({ secret: true, difficultyHidden: true })).state;
    s = run(s, { type: "acceptRoll", by: alice, rollId: 1 }).state;
    const rolled = run(s, { type: "declareGear", by: alice, rollId: 1, gearIds: ["laser"] });
    s = rolled.state;
    expect(s.rolls[0]!.phase).toBe("awaitingOutcome");
    const ev = rolled.events.at(-1)!;
    expect(ev.audience).toEqual({ kind: "players", playerIds: ["alice"] });
    if (ev.type !== "rollUpdated") throw new Error("wrong event");
    expect(ev.roll.dice).toBeUndefined();
    expect(ev.roll.outcome).toBeUndefined();
    expect(ev.roll.difficulty).toBeUndefined();

    // The player can't spend until told how it went; then spends blind.
    expect(apply(s, { type: "spendMoxie", by: alice, rollId: 1, characterId: "c1", count: 1, direction: "help" }).ok).toBe(false);
    s = run(s, { type: "tellOutcome", by: gm, rollId: 1, outcome: "failure" }).state;
    const view = projectForPlayer(s, "alice").rolls[0]!;
    expect(view).toMatchObject({ phase: "moxie", perceived: "failure" });
    expect(view.dice).toBeUndefined();
    expect(projectForPlayer(s, "bob").rolls).toEqual([]);
    s = run(s, { type: "spendMoxie", by: alice, rollId: 1, characterId: "c1", count: 2, direction: "help" }).state;
    expect(s.characters.c1!.moxie).toBeLessThanOrEqual(8);
  });

  it("redacts a hidden DIFF on open rolls but shows dice", () => {
    const roll: RollSession = {
      id: 1, characterId: "c1", action: "x", terms: { stat: "violence", skill: "guns", secret: false }, difficulty: 3,
      difficultyHidden: true, armour: 0, armourAuto: false, bump: 0, effect: "none", successModifier: 0, situational: 0, phase: "moxie", gearIds: [], spends: [],
      moxieOrder: ["c1"], moxieTurn: 0, dice: dice(1, [5, 5]), outcome: { diceSuccesses: 2, net: 2, succeeded: false, margin: -1 },
    };
    const v = redactRoll(roll);
    expect(v.difficulty).toBeUndefined();
    expect(v.dice?.faces).toEqual([5, 5]);
    expect(v.outcome).toEqual({ diceSuccesses: 2, net: 2 });
  });
});

describe("projection (D5, D9)", () => {
  it("never puts a secret side into the public projection", () => {
    const s = setup();
    const pub = projectPublic(s);
    expect(pub).toHaveLength(2);
    expect(JSON.stringify(pub)).not.toContain("Romantics");
    expect(JSON.stringify(pub)).not.toContain("Ice cream cone");
    expect(JSON.stringify(pub)).not.toContain("Commies");
  });

  it("gives each player only their own secrets", () => {
    const s = setup();
    const a = projectForPlayer(s, "alice");
    expect(Object.keys(a.secrets)).toEqual(["c1"]);
    expect(JSON.stringify(a)).not.toContain("Commies");
    expect(projectForPlayer(s, "carol").secrets).toEqual({});
  });

  it("builds a view for every owner and requested player, nothing more", () => {
    const m = projectMirror(setup(), ["carol"]);
    expect(m.views.map((v) => v.playerId).sort()).toEqual(["alice", "bob", "carol"]);
    expect(JSON.stringify(m)).not.toContain('"rng"');
  });
});

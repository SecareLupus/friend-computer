import { describe, expect, it } from "vitest";
import { blankCharacter, isIllegal, type CharacterData, type GearItem } from "./character.js";
import { initiativeOrder } from "./combat.js";
import { apply } from "./engine.js";
import { projectForPlayer } from "./project.js";
import { createGameState, migrateState, type GameState } from "./state.js";
import type { Action, GameEvent } from "./types.js";
import { applyGenericWound, applySpecificWound, armourAgainst, healWounds, woundForMargin } from "./wounds.js";

const gm = { kind: "gm" } as const;
const alice = { kind: "player", playerId: "alice" } as const;
const bob = { kind: "player", playerId: "bob" } as const;
const fine = { hurt: false, injured: false, maimed: false, dead: false };

const laser: GearItem = { id: "laser", name: "Laser pistol", level: 1, kind: "weapon", damageType: "laser" };
const club: GearItem = { id: "club", name: "Club", level: 1, kind: "weapon", damageType: "melee" };
const reflec: GearItem = { id: "reflec", name: "Reflec", level: 2, kind: "armour", protects: ["laser"] };
const vest: GearItem = { id: "vest", name: "Vest", level: 1, kind: "armour" };

const ann: CharacterData = {
  ...blankCharacter("Ann"),
  owner: "alice",
  clearance: "orange",
  stats: { brains: 0, chutzpah: 0, mechanics: 0, violence: 3 },
  buttons: { violence: ["being shushed"], treason: ["paperwork"] },
  gear: [laser, club],
  secret: { mutantPower: "Pyrokinesis", treasonousGear: [], evidence: [], favours: [] },
};
const ben: CharacterData = { ...blankCharacter("Ben"), owner: "bob", gear: [reflec, vest] };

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
const setup = (seed = "c") =>
  run(createGameState(seed), { type: "createCharacter", by: gm, data: ann }, { type: "createCharacter", by: gm, data: ben }).state;
const err = (s: GameState, a: Action) => {
  const r = apply(s, a);
  return r.ok ? undefined : r.error;
};

describe("wound rules (p34)", () => {
  it("escalates a checked box to the next one", () => {
    expect(applySpecificWound(fine, "hurt")).toEqual({ ...fine, hurt: true });
    expect(applySpecificWound({ ...fine, injured: true }, "injured")).toEqual({ ...fine, injured: true, maimed: true });
    const all = { hurt: true, injured: true, maimed: true, dead: true };
    expect(applySpecificWound(all, "hurt")).toEqual(all);
  });

  it("generic wounds start at Hurt", () => {
    expect(applyGenericWound({ ...fine, hurt: true })).toEqual({ ...fine, hurt: true, injured: true });
  });

  it("hit severity: DIFF met → Hurt, each extra success one step worse", () => {
    expect([0, 1, 2, 3, 7].map(woundForMargin)).toEqual(["hurt", "injured", "maimed", "dead", "dead"]);
  });

  it("heals most severe first, never Dead", () => {
    const w = { hurt: true, injured: false, maimed: true, dead: true };
    expect(healWounds(w, 1)).toEqual({ ...w, maimed: false });
    expect(healWounds(w, 3)).toEqual({ ...fine, dead: true });
  });

  it("picks the best armour that stops the declared weapon; no stacking", () => {
    expect(armourAgainst([reflec, vest], [laser])).toBe(2);
    expect(armourAgainst([reflec, vest], [club])).toBe(1);
    expect(armourAgainst([reflec, vest], [])).toBe(2);
    expect(armourAgainst([], [laser])).toBe(0);
  });

  it("knows illegal items (pp. 17, 37)", () => {
    const blue: GearItem = { ...laser, clearance: "blue" };
    expect(isIllegal(blue, { clearance: "red" }, false)).toBe(true);
    expect(isIllegal(blue, { clearance: "red" }, true)).toBe(false); // assigned
    expect(isIllegal({ ...laser, clearance: "treason" }, { clearance: "ultraviolet" }, true)).toBe(true);
  });
});

describe("attacks and heals through the roll session", () => {
  function attack(s: GameState, gearIds: string[], over: Partial<Extract<Action, { type: "requestRoll" }>> = {}) {
    return run(
      s,
      { type: "requestRoll", by: gm, characterId: "c1", action: "Shoot Ben", stat: "violence", skill: "guns", secret: false, difficulty: 1, targetId: "c2", effect: "attack", ...over } as Action,
      { type: "acceptRoll", by: alice, rollId: 1 },
      { type: "declareGear", by: alice, rollId: 1, gearIds },
    ).state;
  }

  it("works out armour from the declared weapon", () => {
    expect(attack(setup(), ["laser"]).rolls[0]!.armour).toBe(2);
    expect(attack(setup(), ["club"]).rolls[0]!.armour).toBe(1);
    expect(attack(setup(), ["laser"], { armour: 0 }).rolls[0]!.armour).toBe(0); // GM-set wins
  });

  it("wounds the target by margin when the attack resolves", () => {
    for (const seed of ["a", "b", "c", "d", "e", "f"]) {
      let s = attack(setup(seed), ["laser"]);
      const o = s.rolls[0]!.outcome!;
      s = run(s, { type: "passMoxie", by: alice, rollId: 1, characterId: "c1" }, { type: "passMoxie", by: bob, rollId: 1, characterId: "c2" }).state;
      const closed = run(s, { type: "closeMoxie", by: gm, rollId: 1 });
      const wounds = closed.state.characters.c2!.wounds;
      if (o.succeeded) {
        expect(wounds[woundForMargin(o.margin)]).toBe(true);
        expect(closed.events.at(-1)).toMatchObject({ type: "characterChanged", characterId: "c2", audience: { kind: "gm" } });
      } else {
        expect(wounds).toEqual(fine);
      }
    }
  });

  it("validates effects", () => {
    const s = setup();
    const base = { type: "requestRoll", by: gm, characterId: "c1", action: "x", stat: "violence", skill: "guns", secret: false, difficulty: 1 } as const;
    expect(err(s, { ...base, effect: "heal" })).toContain("needs a character");
    expect(err(s, { ...base, effect: "attack" })).toContain("needs a target");
    expect(err(s, { ...base, effect: "attack", targetNpc: "Scrubot", targetId: "c2" })).toContain("not both");
    expect(err(s, { ...base, effect: "heal", targetId: "c1" })).toBeUndefined(); // heal yourself
  });

  it("adds the round's bump to the NODE penalty", () => {
    let s = run(setup(), { type: "startCombat", by: gm, combatants: [{ characterId: "c1" }, { characterId: "c2" }] }).state;
    s = run(s, { type: "setBump", by: alice, combatantId: "k1", bump: 2 }).state;
    s = attack(s, []);
    expect(s.rolls[0]!.bump).toBe(2);
    expect(s.rolls[0]!.dice!.node).toBe(3 + 2 - 2); // Violence 3 + Guns 2 − bump 2
  });
});

describe("combat (p32)", () => {
  const start = (s: GameState) =>
    run(s, {
      type: "startCombat",
      by: gm,
      combatants: [{ characterId: "c1" }, { characterId: "c2" }, { name: "Bot", clearance: "red" }, { name: "Boss", clearance: "blue" }],
    }).state;

  it("orders by clearance, then table order from the starting seat", () => {
    const s = start(setup());
    const order = initiativeOrder(s.combat!, s.characters).map((g) => [g.label, g.combatantIds]);
    expect(order).toEqual([["blue", ["k4"]], ["orange", ["k1"]], ["red", ["k2", "k3"]]]);
  });

  it("rotates the start seat, resets bumps and passes on Computer-first each round", () => {
    let s = start(setup());
    s = run(s, { type: "setBump", by: bob, combatantId: "k2", bump: 5 }).state;
    expect(initiativeOrder(s.combat!, s.characters)[0]!.combatantIds).toEqual(["k2"]); // red + 5 = indigo, above blue
    s = { ...s, combat: { ...s.combat!, computerFirstNext: true } };
    s = run(s, { type: "nextRound", by: gm }).state;
    expect(s.combat).toMatchObject({ round: 2, startIndex: 1, computerFirst: true, computerFirstNext: false });
    expect(s.combat!.combatants.every((c) => c.bump === 0)).toBe(true);
    expect(initiativeOrder(s.combat!, s.characters).at(-1)!.combatantIds).toEqual(["k2", "k3"]);
  });

  it("throttling drops a combatant a group", () => {
    let s = start(setup());
    s = run(s, { type: "applyCorrection", by: gm, characterId: "c1", correction: "throttling" }).state;
    expect(initiativeOrder(s.combat!, s.characters).find((g) => g.combatantIds.includes("k1"))!.label).toBe("red");
  });

  it("only owners bump, within 0–5; only the GM runs rounds", () => {
    const s = start(setup());
    expect(err(s, { type: "setBump", by: bob, combatantId: "k1", bump: 1 })).toContain("own");
    expect(err(s, { type: "setBump", by: alice, combatantId: "k1", bump: 6 })).toContain("0–5");
    expect(err(s, { type: "nextRound", by: alice })).toContain("GM");
    expect(run(s, { type: "endCombat", by: gm }).state.combat).toBeUndefined();
  });

  it("is in every player's view", () => {
    expect(projectForPlayer(start(setup()), "bob").combat?.round).toBe(1);
  });
});

describe("Moxie, Losing It, XP and Treason", () => {
  it("caps Moxie at 8 and floors at 0", () => {
    let s = run(setup(), { type: "adjustMoxie", by: gm, characterId: "c1", delta: 5, reason: "great joke" }).state;
    expect(s.characters.c1!.moxie).toBe(8);
    s = run(s, { type: "adjustMoxie", by: gm, characterId: "c1", delta: -8 }).state;
    expect(s.characters.c1!.moxie).toBe(0);
  });

  it("Losing It: at 0 Moxie, on one of their buttons; ends at 1+ Moxie or death (D20)", () => {
    let s = setup();
    expect(err(s, { type: "startLosingIt", by: gm, characterId: "c1", button: "being shushed" })).toContain("still has Moxie");
    s = run(s, { type: "adjustMoxie", by: gm, characterId: "c1", delta: -8 }).state;
    expect(err(s, { type: "startLosingIt", by: gm, characterId: "c1", button: "puppies" })).toContain("buttons");
    s = run(s, { type: "startLosingIt", by: gm, characterId: "c1", button: "being shushed" }).state;
    expect(s.characters.c1!.losingIt).toBe("being shushed");
    expect(run(s, { type: "adjustMoxie", by: gm, characterId: "c1", delta: 1 }).state.characters.c1!.losingIt).toBeUndefined();
    expect(run(s, { type: "applyWound", by: gm, characterId: "c1", wound: "dead" }).state.characters.c1!.losingIt).toBeUndefined();
  });

  it("adjusts XP and Treason Stars (capped 0–5)", () => {
    let s = run(setup(), { type: "adjustXp", by: gm, characterId: "c1", delta: -100, reason: "failed mission" }).state;
    expect(s.characters.c1!.xp).toBe(100);
    s = run(s, { type: "adjustTreason", by: gm, characterId: "c1", delta: 5 }, { type: "adjustTreason", by: gm, characterId: "c1", delta: 2 }).state;
    expect(s.characters.c1!.treasonStars).toBe(5);
    expect(err(s, { type: "adjustTreason", by: alice, characterId: "c1", delta: -1 })).toContain("GM");
  });
});

describe("corrections (p46)", () => {
  const correct = (c: Extract<Action, { type: "applyCorrection" }>["correction"], extra = {}) =>
    run(setup(), { type: "applyCorrection", by: gm, characterId: "c1", correction: c, ...extra }).state.characters.c1!;

  it("applies the mechanical ones; never removes flags", () => {
    expect(correct("warning")).toMatchObject({ treasonStars: 1, wounds: { ...fine, hurt: true } });
    expect(correct("execution").wounds.dead).toBe(true);
    expect(correct("fine", { amount: 50 }).xp).toBe(150);
    expect(correct("publicHating", { button: "crowds" }).buttons.violence).toEqual(["being shushed", "crowds"]);
    expect(correct("brainscrub").stats).toEqual({ brains: 0, chutzpah: -1, mechanics: -1, violence: 2 });
    expect(correct("deletion").clonesRemaining).toBe(0);
    expect(correct("prescription")).toMatchObject({ treasonStars: 0 });
  });

  it("needs the details some corrections take", () => {
    expect(err(setup(), { type: "applyCorrection", by: gm, characterId: "c1", correction: "fine" })).toContain("XP");
    expect(err(setup(), { type: "applyCorrection", by: gm, characterId: "c1", correction: "publicHating" })).toContain("button");
  });
});

describe("death and clones (p35, D20)", () => {
  it("decants the next clone: number +1, pool −1, 4 Moxie, wounds and flags cleared, the rest kept", () => {
    let s = setup();
    expect(err(s, { type: "newClone", by: gm, characterId: "c1" })).toContain("not dead");
    s = run(
      s,
      { type: "adjustTreason", by: gm, characterId: "c1", delta: 3 },
      { type: "adjustXp", by: gm, characterId: "c1", delta: 50 },
      { type: "applyWound", by: gm, characterId: "c1", wound: "dead" },
      { type: "newClone", by: gm, characterId: "c1" },
    ).state;
    expect(s.characters.c1).toMatchObject({ cloneNumber: 2, clonesRemaining: 4, moxie: 4, treasonStars: 0, wounds: fine, xp: 250, clearance: "orange" });
    expect(s.characters.c1!.secret.mutantPower).toBe("Pyrokinesis");
  });

  it("dead-dead with no clones left", () => {
    const s = run(
      setup(),
      { type: "applyCorrection", by: gm, characterId: "c1", correction: "deletion" },
      { type: "applyCorrection", by: gm, characterId: "c1", correction: "execution" },
    ).state;
    expect(err(s, { type: "newClone", by: gm, characterId: "c1" })).toContain("dead-dead");
  });
});

describe("accusations (pp. 45–46)", () => {
  it("only at the same or lower clearance; the GM rules, and a weak case backfires", () => {
    let s = setup(); // Ann orange, Ben red
    expect(err(s, { type: "accuse", by: bob, accuserId: "c2", accusedId: "c1", charge: "Commie" })).toContain("higher clearance");
    expect(err(s, { type: "accuse", by: bob, accuserId: "c1", accusedId: "c2", charge: "x" })).toContain("do not play");
    const made = run(s, { type: "accuse", by: alice, accuserId: "c1", accusedId: "c2", charge: "Reads books", evidence: "Saw it" });
    expect(made.events[0]).toMatchObject({ type: "accusationUpdated", change: "made", audience: { kind: "all" }, accusation: { sameClearance: false } });
    s = run(made.state, { type: "resolveAccusation", by: gm, accusationId: 1, verdict: "upheld" }).state;
    expect(s.characters.c2!.treasonStars).toBe(1);
    s = run(s, { type: "accuse", by: alice, accuserId: "c1", accusedId: "c2", charge: "Looked at me funny" }).state;
    s = run(s, { type: "resolveAccusation", by: gm, accusationId: 2, verdict: "backfired" }).state;
    expect(s.characters.c1!.treasonStars).toBe(1);
    expect(s.accusations).toEqual([]);
  });

  it("private reports go only to the accuser (and the GM)", () => {
    const { state, events } = run(setup(), { type: "accuse", by: alice, accuserId: "c1", accusedId: "c2", charge: "x", private: true });
    expect(events[0]!.audience).toEqual({ kind: "players", playerIds: ["alice"] });
    expect(projectForPlayer(state, "bob").accusations).toEqual([]);
    expect(projectForPlayer(state, "alice").accusations).toHaveLength(1);
  });
});

describe("mutant powers and favours (pp. 31, 42)", () => {
  it("a power note spends Moxie now and reaches only the GM and the user", () => {
    const { state, events } = run(setup(), { type: "usePower", by: alice, characterId: "c1", target: "Ben's pants", moxie: 3, cover: "I sneeze" });
    expect(state.characters.c1!.moxie).toBe(5);
    expect(events[0]).toMatchObject({ type: "powerUpdated", change: "used", audience: { kind: "players", playerIds: ["alice"] }, use: { power: "Pyrokinesis" } });
    expect(projectForPlayer(state, "bob").powerUses).toEqual([]);
    const closed = run(state, { type: "closePower", by: gm, powerUseId: 1, note: "Pants on fire" });
    expect(closed.state.powerUses).toEqual([]);
    expect(closed.events[0]).toMatchObject({ change: "closed", note: "Pants on fire" });
    expect(err(setup(), { type: "usePower", by: bob, characterId: "c2", target: "x", moxie: 1, cover: "y" })).toContain("no mutant power");
  });

  it("favours: request → GM prices → player pays, or declines; GM may refuse", () => {
    let s = run(setup(), { type: "requestFavour", by: alice, characterId: "c1", source: "secretSociety", request: "A spare laser" }).state;
    expect(err(s, { type: "acceptFavour", by: alice, favourId: 1 })).toContain("price");
    s = run(s, { type: "priceFavour", by: gm, favourId: 1, cost: 2 }).state;
    expect(err(s, { type: "acceptFavour", by: bob, favourId: 1 })).toContain("do not play");
    s = run(s, { type: "acceptFavour", by: alice, favourId: 1 }).state;
    expect(s.characters.c1).toMatchObject({ moxie: 6, secret: { favours: ["A spare laser"] } });
    expect(s.favours).toEqual([]);
    s = run(s, { type: "requestFavour", by: alice, characterId: "c1", source: "serviceGroup", request: "Forms" }).state;
    const refused = run(s, { type: "refuseFavour", by: gm, favourId: 2, reason: "No" });
    expect(refused.events[0]).toMatchObject({ change: "refused", reason: "No" });
  });
});

describe("migration v2 → v11", () => {
  it("adds Phase C state and new roll fields", () => {
    const v2 = { ...createGameState("m"), schemaVersion: 2, rolls: [{ id: 1 }] } as Record<string, unknown>;
    delete v2.accusations;
    delete v2.powerUses;
    delete v2.favours;
    delete v2.nextRequestId;
    delete v2.run;
    expect(migrateState(v2)).toMatchObject({ schemaVersion: 11, vtt: { manageScenes: true }, details: [], oracle: [], npcs: [], history: [], events: { stocked: {}, queued: [] }, assist: { touched: [] }, run: { number: 1, phase: "alert" }, accusations: [], favours: [], powerUses: [], nextRequestId: 1, rolls: [{ id: 1, effect: "none", bump: 0, armourAuto: false }] });
  });
});

describe("migration v4 → v5", () => {
  it("turns the single objective fields into lists", () => {
    const v4 = JSON.parse(JSON.stringify(createGameState("m"))) as Record<string, unknown>;
    v4.schemaVersion = 4;
    v4.characters = { c1: { ...blankCharacter("Ann"), id: "c1", missionObjective: "Find it", secret: { treasonousGear: [], evidence: [], favours: [], secretObjective: "Steal it" } } };
    const s = migrateState(v4);
    if (typeof s === "string") throw new Error(s);
    expect(s.characters.c1).toMatchObject({ objectives: ["Find it"], secret: { objectives: ["Steal it"] } });
    expect(s.characters.c1).not.toHaveProperty("missionObjective");
  });
});

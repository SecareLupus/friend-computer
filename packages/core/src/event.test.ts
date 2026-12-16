import { describe, expect, it } from "vitest";
import { blankCharacter } from "./character.js";
import { apply } from "./engine.js";
import { pendingObjectives, type EventPack } from "./event.js";
import { oracleAnswer } from "./oracle.js";
import type { MapTables, RoomType } from "./map.js";
import type { MissionPack } from "./mission.js";
import { projectForPlayer } from "./project.js";
import { createGameState, type GameState } from "./state.js";
import type { Action } from "./types.js";

const gm = { kind: "gm" } as const;
const t = (id: string, extra: Partial<RoomType> = {}): RoomType => ({ id, name: id, tier: "must", clearance: "red", size: [5, 8], vent: true, secret: "never", ...extra });
const tables: MapTables = {
  roomTypes: [
    t("dorm", { count: [3, 3] }),
    t("vats", { hub: true, size: [10, 12] }),
    t("office", { clearance: "orange", count: [2, 2] }),
    t("meeting", { secret: "always", size: [4, 5] }),
    t("tube", { link: "transtube" }),
    t("lift", { link: "lift", tier: "should" }),
    t("bulkhead", { link: "bulkhead" }),
  ],
};

const pack: EventPack = {
  id: "test",
  name: "Test events",
  grammar: { noise: [{ value: "A klaxon", weight: 1 }] },
  events: [
    { id: "hallCrowd", title: "Crowd", kind: "obstacle", halls: ["standard", "busy", "concourse", "narrow"], gm: "A crowd blocks {here}.", players: "{noise} sounds; the crowd surges." },
    { id: "vatLeak", title: "Leak", kind: "threat", rooms: ["vats"], gm: "The vats in {here} leak.", npc: "vatWorker" },
    { id: "pa", title: "Announcement", kind: "computer", gm: "The Computer speaks.", players: "Attention, {my_name}.", private: true },
    { id: "vend", title: "Vending machine", kind: "opportunity", gm: "A vending machine gives {my_name} a note: {objective}", players: "The machine beeps and gives {my_name} a note.", delivery: true },
  ],
};

const missions: MissionPack = {
  id: "m",
  name: "M",
  grammar: { name: [{ value: "Operation X", weight: 1 }], soc: [{ value: "Blow up the vats.", weight: 1 }], bait: [{ value: "Meet in the ducts.", weight: 1 }] },
  sections: [{ title: "Mission name", expr: "{name}", audience: "players" }],
  objectives: [{ title: "Society", visibility: "secret", scope: "each", rules: ["soc"], delivery: "later", hook: "bait" }],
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

function setup(seed = "events"): GameState {
  return run(
    createGameState(seed),
    { type: "createCharacter", by: gm, data: { ...blankCharacter("Ann"), owner: "p1" } },
    { type: "createCharacter", by: gm, data: { ...blankCharacter("Ben"), owner: "p2" } },
    { type: "setEventPack", by: gm, pack },
    { type: "generateSector", by: gm, tables },
  );
}

const issued = (s: GameState) =>
  run(s, { type: "setMissionPack", by: gm, pack: missions }, { type: "generateMission", by: gm, excludeAi: false, keys: {}, names: ["Zed"], roomNames: {} }, { type: "issueMission", by: gm });

describe("random events (M2.5)", () => {
  it("events fit the place: hallway events in hallways, room events in their rooms", () => {
    let s = setup();
    s = run(s, { type: "drawEvent", by: gm, where: { at: "hall" }, kinds: ["obstacle"] });
    expect(s.events.drawn).toMatchObject({ specId: "hallCrowd", where: { kind: "hall" }, players: "A klaxon sounds; the crowd surges." });
    expect(s.events.drawn?.gm).toMatch(/^A crowd blocks the \w+ hallway between the|^A crowd blocks the concourse/);
    const vats = s.sector?.subsectors[0]?.floor?.rooms.find((r) => r.typeId === "vats");
    s = run(s, { type: "drawEvent", by: gm, where: { at: "room", id: vats!.id }, kinds: ["threat"] });
    expect(s.events.drawn).toMatchObject({ specId: "vatLeak", npcRoleId: "vatWorker", gm: "The vats in the vats leak." });
    expect(apply(s, { type: "drawEvent", by: gm, where: { at: "anywhere" }, kinds: ["threat"] }).ok).toBe(false);
  });

  it("about half of 'somewhere on this floor' draws are hallways", () => {
    let s = setup("half");
    let halls = 0;
    for (let i = 0; i < 200; i++) {
      s = run(s, { type: "drawEvent", by: gm, where: { at: "floor" } });
      if (s.events.drawn?.where.kind === "hall") halls++;
    }
    expect(halls).toBeGreaterThan(70);
    expect(halls).toBeLessThan(130);
  });

  it("re-roll changes the event, pick from 3 offers distinct ones; same seed, same events", () => {
    // In a hallway two events fit: the crowd, and the announcement (anywhere).
    let s = run(setup(), { type: "drawEvent", by: gm, where: { at: "hall" } });
    const first = s.events.drawn!;
    s = run(s, { type: "rerollEvent", by: gm, eventId: first.id });
    expect(s.events.drawn?.specId).not.toBe(first.specId);
    s = run(s, { type: "offerEvents", by: gm, eventId: first.id });
    const specs = s.events.options!.map((o) => o.specId);
    expect(new Set(specs).size).toBe(specs.length);
    s = run(s, { type: "pickEvent", by: gm, index: 0 });
    expect(s.events.drawn?.specId).toBe(specs[0]);
    const again = run(setup(), { type: "drawEvent", by: gm, where: { at: "hall" } });
    expect(again.events.drawn).toEqual(first);
  });

  it("running posts the players' line: public, or privately to one owner; nothing before", () => {
    let s = run(setup(), { type: "drawEvent", by: gm, where: { at: "anywhere" }, kinds: ["computer"] });
    const card = s.events.drawn!;
    expect(JSON.stringify(projectForPlayer(s, "p1"))).not.toContain("Attention");
    const r = apply(s, { type: "runEvent", by: gm, eventId: card.id });
    if (!r.ok) throw new Error(r.error);
    const ran = r.events.find((e) => e.type === "eventRan");
    const owner = s.characters[card.characterId!]!.owner;
    expect(ran?.audience).toEqual({ kind: "players", playerIds: [owner] });
    s = r.state;
    expect(s.events.drawn).toBeUndefined();
    expect(s.events.log.map((e) => e.id)).toEqual([card.id]);
    s = run(s, { type: "drawEvent", by: gm, where: { at: "hall" }, kinds: ["obstacle"] });
    const pub = apply(s, { type: "runEvent", by: gm, eventId: s.events.drawn!.id });
    expect(pub.ok && pub.events.find((e) => e.type === "eventRan")?.audience).toEqual({ kind: "all" });
  });

  it("delivery: forced for an objective, or by chance; addressed privately to the owner", () => {
    let s = issued(setup());
    const pending = pendingObjectives(s);
    expect(pending).toHaveLength(2);
    s = run(s, { type: "drawEvent", by: gm, where: { at: "anywhere" }, objectiveSlotId: pending[1]!.id });
    expect(s.events.drawn).toMatchObject({ specId: "vend", objectiveSlotId: pending[1]!.id, characterId: pending[1]!.characterId, private: true });
    expect(s.events.drawn?.gm).toContain("Blow up the vats.");
    // Running it delivers the objective, privately to its owner.
    const owner = s.characters[pending[1]!.characterId!]!.owner!;
    const r = apply(s, { type: "runEvent", by: gm, eventId: s.events.drawn!.id });
    if (!r.ok) throw new Error(r.error);
    expect(r.events.map((e) => [e.type, e.audience])).toEqual([
      ["eventsUpdated", { kind: "gm" }],
      ["eventRan", { kind: "players", playerIds: [owner] }],
      ["objectiveIssued", { kind: "players", playerIds: [owner] }],
    ]);
    expect(pendingObjectives(r.state)).toHaveLength(1);
    // Chance 100: every random draw delivers; 0: none does.
    s = run(s, { type: "setEventOptions", by: gm, deliveryChance: 100 }, { type: "drawEvent", by: gm, where: { at: "hall" } });
    expect(s.events.drawn?.specId).toBe("vend");
    // The kind filter holds for random deliveries: the pack's only delivery is an opportunity.
    for (let i = 0; i < 10; i++) {
      s = run(s, { type: "drawEvent", by: gm, where: { at: "hall" }, kinds: ["obstacle"] });
      expect(s.events.drawn?.specId).toBe("hallCrowd");
    }
    s = run(s, { type: "setEventOptions", by: gm, deliveryChance: 0 });
    for (let i = 0; i < 20; i++) {
      s = run(s, { type: "drawEvent", by: gm, where: { at: "floor" } });
      expect(s.events.drawn?.specId).not.toBe("vend");
    }
  });

  it("floors are stocked on generation, GM-only; re-rolls keep locked rooms' events; next mission clears", () => {
    let s = setup("stock");
    const stocked = s.events.stocked.s1 ?? [];
    expect(stocked.length).toBeGreaterThan(0);
    expect(stocked.every((e) => e.subsectorId === "s1" && e.objectiveSlotId === undefined)).toBe(true);
    expect(JSON.stringify(projectForPlayer(s, "p1"))).not.toContain(stocked[0]!.gm);
    // Lock a room with an event; it survives a re-roll.
    const roomEvent = stocked.find((e) => e.where.kind === "room") ?? (run(s, { type: "stockFloor", by: gm }).events.stocked.s1 ?? []).find((e) => e.where.kind === "room");
    if (roomEvent && roomEvent.where.kind === "room") {
      s = run(s, { type: "setRoomLocked", by: gm, subsectorId: "s1", roomId: roomEvent.where.id!, locked: true });
      if (!s.events.stocked.s1?.some((e) => e.id === roomEvent.id)) s = run(s, { type: "stockFloor", by: gm });
      const roomId = roomEvent.where.id;
      const kept = s.events.stocked.s1?.find((e) => e.where.kind === "room" && e.where.id === roomId);
      s = run(s, { type: "rerollFloor", by: gm, subsectorId: "s1" });
      expect(s.events.stocked.s1).toContainEqual(kept);
    }
    // Running a stocked event marks it.
    const any = s.events.stocked.s1![0]!;
    s = run(s, { type: "runEvent", by: gm, eventId: any.id });
    expect(s.events.stocked.s1?.find((e) => e.id === any.id)?.ran).toBe(true);
    expect(apply(s, { type: "runEvent", by: gm, eventId: any.id }).ok).toBe(false);
    // Moving to a new floor stocks it.
    s = run(s, { type: "goToSubsector", by: gm, subsectorId: "s2" });
    expect(s.events.stocked.s2).toBeDefined();
    const next = run(s, { type: "startNextRun", by: gm });
    expect(next.events).toMatchObject({ stocked: {}, log: [], pack: { id: "test" } });
  });

  it("no auto-stock unless Pacing is at Lead (D24); only the GM draws", () => {
    const s = run(createGameState("off"), { type: "setEventPack", by: gm, pack }, { type: "setAssist", by: gm, area: "pacing", pin: "help" }, { type: "generateSector", by: gm, tables });
    expect(s.events.stocked).toEqual({});
    expect(apply(s, { type: "drawEvent", by: { kind: "player", playerId: "p1" }, where: { at: "anywhere" } }).ok).toBe(false);
  });
});

describe("triggers and topics (D24)", () => {
  const tpack: EventPack = {
    ...pack,
    events: [
      ...pack.events,
      { id: "watch", title: "The Computer watches", kind: "computer", topics: ["computer_attention"], gm: "A camera swivels to {my_name}.", players: "A camera swivels to {my_name}." },
      { id: "heat", title: "IntSec takes an interest", kind: "threat", topics: ["intsec_heat"], gm: "IntSec asks about {my_name}." },
      { id: "fresh", title: "Fresh clone", kind: "ambient", topics: ["decant"], gm: "{my_name} is decanted." },
      { id: "after", title: "After the shooting", kind: "obstacle", topics: ["aftermath"], gm: "Cleanup bots arrive." },
      { id: "vatBoom", title: "Vat explosion", kind: "threat", features: ["vats"], gm: "A vat in {here} explodes." },
    ],
  };
  const ftables: MapTables = { roomTypes: tables.roomTypes.map((r) => (r.id === "vats" ? { ...r, features: ["vats"] } : r)) };
  const base = () =>
    run(
      createGameState("trig"),
      { type: "createCharacter", by: gm, data: { ...blankCharacter("Ann"), owner: "p1", treasonStars: 3 } },
      { type: "setEventPack", by: gm, pack: tpack },
      { type: "generateSector", by: gm, tables: ftables },
    );

  it("topic events never turn up in random draws; a feature event fits any room with the feature", () => {
    let s = base();
    for (let i = 0; i < 40; i++) {
      s = run(s, { type: "drawEvent", by: gm, where: { at: "floor" } });
      expect(["watch", "heat", "fresh", "after"]).not.toContain(s.events.drawn?.specId);
    }
    // Go where the vats are.
    const at = s.sector!.subsectors.find((x) => x.roomTypeIds.includes("vats"))!;
    if (at.id !== s.sector!.current) s = run(s, { type: "goToSubsector", by: gm, subsectorId: at.id });
    const floor = s.sector!.subsectors.find((x) => x.id === s.sector!.current)!.floor!;
    const vats = floor.rooms.find((r) => r.typeId === "vats")!;
    s = run(s, { type: "drawEvent", by: gm, where: { at: "room", id: vats.id }, kinds: ["threat"] });
    expect(s.events.drawn?.specId).toBe("vatBoom");
    const dorm = floor.rooms.find((r) => r.typeId !== "vats" && !r.secret)!;
    expect(apply(s, { type: "drawEvent", by: gm, where: { at: "room", id: dorm.id }, kinds: ["threat"] }).ok).toBe(false);
    // "Suggest" for a topic draws from it.
    s = run(s, { type: "drawEvent", by: gm, where: { at: "floor" }, topic: "computer_attention", characterId: "c1" });
    expect(s.events.drawn).toMatchObject({ specId: "watch", characterId: "c1", gm: "A camera swivels to Ann." });
  });

  it("heat, decant and aftermath queue events at Lead; Quiet doesn't; queued events stay until moot", () => {
    let s = run(base(), { type: "adjustTreason", by: gm, characterId: "c1", delta: 1 });
    expect(s.events.queued.map((q) => [q.specId, q.trigger?.kind, q.characterId])).toEqual([["heat", "intsec_heat", "c1"]]);
    // Not twice for the same Troubleshooter.
    s = run(s, { type: "adjustTreason", by: gm, characterId: "c1", delta: 1 });
    expect(s.events.queued).toHaveLength(1);
    // Moot when the flags drop below 4.
    s = run(s, { type: "adjustTreason", by: gm, characterId: "c1", delta: -3 });
    expect(s.events.queued).toEqual([]);
    // Aftermath: queued at combat's end, moot when a new combat starts.
    s = run(s, { type: "startCombat", by: gm, combatants: [{ characterId: "c1" }] }, { type: "endCombat", by: gm });
    expect(s.events.queued.map((q) => q.specId)).toEqual(["after"]);
    const id = s.events.queued[0]!.id;
    s = run(s, { type: "rerollEvent", by: gm, eventId: id });
    expect(s.events.queued[0]).toMatchObject({ specId: "after", trigger: { kind: "aftermath" } });
    s = run(s, { type: "startCombat", by: gm, combatants: [{ characterId: "c1" }] });
    expect(s.events.queued).toEqual([]);
    // Pacing pinned Quiet: nothing is prepared.
    s = run(s, { type: "endCombat", by: gm }, { type: "discardEvent", by: gm, eventId: s.events.queued[0]?.id ?? "x" });
    s = run(s, { type: "setAssist", by: gm, area: "pacing", pin: "quiet" }, { type: "startCombat", by: gm, combatants: [{ characterId: "c1" }] }, { type: "endCombat", by: gm });
    expect(s.events.queued).toEqual([]);
  });

  it("the Computer's die prepares a correction at Rulings Lead, moot when the team moves", () => {
    // Most Wanted: attention on any face (p45 extrapolation), so the roll is sure to trigger it.
    let s = run(base(), { type: "adjustTreason", by: gm, characterId: "c1", delta: 2 });
    s = run(s, ...s.events.queued.map((q): Action => ({ type: "discardEvent", by: gm, eventId: q.id })));
    const p1 = { kind: "player", playerId: "p1" } as const;
    s = run(
      s,
      { type: "requestRoll", by: gm, characterId: "c1", action: "Sneak past", stat: "brains", skill: "stealth", secret: false, difficulty: 2 },
      { type: "acceptRoll", by: p1, rollId: 1 },
      { type: "declareGear", by: p1, rollId: 1, gearIds: [] },
    );
    expect(s.events.queued.map((q) => [q.specId, q.trigger?.kind])).toEqual([["watch", "computer_attention"]]);
    const next = s.sector!.subsectors.find((x) => x.id !== s.sector!.current)!;
    expect(run(s, { type: "goToSubsector", by: gm, subsectorId: next.id }).events.queued).toEqual([]);
    // Rulings at Quiet: nothing prepared.
    const q = run(base(), { type: "adjustTreason", by: gm, characterId: "c1", delta: 2 }, { type: "setAssist", by: gm, area: "rulings", pin: "quiet" });
    const quiet = run(
      run(q, ...q.events.queued.map((x): Action => ({ type: "discardEvent", by: gm, eventId: x.id }))),
      { type: "requestRoll", by: gm, characterId: "c1", action: "Sneak past", stat: "brains", skill: "stealth", secret: false, difficulty: 2 },
      { type: "acceptRoll", by: p1, rollId: 1 },
      { type: "declareGear", by: p1, rollId: 1, gearIds: [] },
    );
    expect(quiet.events.queued).toEqual([]);
  });

  it("a private event about a GM-controlled Troubleshooter runs without posting", () => {
    let s = run(createGameState("gmc"), { type: "createCharacter", by: gm, data: blankCharacter("Vic") }, { type: "setEventPack", by: gm, pack });
    s = run(s, { type: "drawEvent", by: gm, where: { at: "anywhere" }, kinds: ["computer"], characterId: "c1" });
    expect(s.events.drawn).toMatchObject({ specId: "pa", private: true, characterId: "c1" });
    const r = apply(s, { type: "runEvent", by: gm, eventId: s.events.drawn!.id });
    expect(r.ok && r.events.map((e) => e.type)).toEqual(["eventsUpdated"]);
  });

  it("running a queued event posts it and removes it from the queue", () => {
    let s = run(base(), { type: "adjustTreason", by: gm, characterId: "c1", delta: 1 });
    const card = s.events.queued[0]!;
    s = run(s, { type: "runEvent", by: gm, eventId: card.id });
    expect(s.events.queued).toEqual([]);
    expect(s.events.log.map((e) => e.id)).toEqual([card.id]);
  });
});

describe("oracle (D24)", () => {
  it("answers by likelihood, with and/but at the edges; GM-only", () => {
    expect(oracleAnswer(1, "even")).toBe("Yes, and…");
    expect(oracleAnswer(30, "even")).toBe("Yes");
    expect(oracleAnswer(50, "even")).toBe("Yes, but…");
    expect(oracleAnswer(52, "even")).toBe("No, but…");
    expect(oracleAnswer(70, "even")).toBe("No");
    expect(oracleAnswer(100, "even")).toBe("No, and…");
    expect(oracleAnswer(50, "certain")).toBe("Yes");
    expect(oracleAnswer(85, "certain")).toBe("Yes, but…");
    const r = apply(createGameState("o"), { type: "askOracle", by: gm, question: "Is the door locked?", likelihood: "likely" });
    if (!r.ok) throw new Error(r.error);
    expect(r.state.oracle).toHaveLength(1);
    expect(r.events[0]?.audience).toEqual({ kind: "gm" });
    expect(apply(r.state, { type: "askOracle", by: { kind: "player", playerId: "p1" }, question: "?", likelihood: "even" }).ok).toBe(false);
  });
});

import { describe, expect, it } from "vitest";
import { blankCharacter } from "./character.js";
import { apply } from "./engine.js";
import { pendingObjectives, type EventPack } from "./event.js";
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

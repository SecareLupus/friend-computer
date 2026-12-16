import { describe, expect, it } from "vitest";
import { assistLevels } from "./assist.js";
import { blankCharacter } from "./character.js";
import { apply } from "./engine.js";
import type { EventPack } from "./event.js";
import type { MapTables, RoomType } from "./map.js";
import type { MissionPack } from "./mission.js";
import { projectMap } from "./project.js";
import { checkFloor } from "./sector-edit.js";
import { createGameState, type GameState } from "./state.js";
import type { Action } from "./types.js";

/** Building by hand (M3 Phase D–E, D24). */

const gm = { kind: "gm" } as const;
const p1 = { kind: "player", playerId: "p1" } as const;
const t = (id: string, extra: Partial<RoomType> = {}): RoomType => ({ id, name: id, tier: "must", clearance: "red", size: [5, 8], vent: true, secret: "never", ...extra });
const tables: MapTables = {
  roomTypes: [
    t("dorm", { name: "Dormitory", count: [2, 2] }),
    t("vats", { name: "Food vats", hub: true, size: [8, 10] }),
    t("office", { clearance: "orange" }),
    t("tube", { link: "transtube" }),
    t("lift", { link: "lift", tier: "should" }),
    t("bulkhead", { link: "bulkhead" }),
  ],
};
const pack: MissionPack = {
  id: "m",
  name: "M",
  grammar: { name: [{ value: "Operation X", weight: 1 }], goal: [{ value: "Fix the vats.", weight: 1 }], soc: [{ value: "Steal a spoon.", weight: 1 }] },
  sections: [
    { title: "Mission name", expr: "{name}", audience: "players" },
    { title: "Objective", expr: "{goal}", audience: "players" },
  ],
  objectives: [{ title: "Secret society", visibility: "secret", scope: "each", rules: ["soc"], delivery: "later" }],
};
const events: EventPack = { id: "e", name: "E", grammar: { x: [{ value: "x", weight: 1 }] }, events: [{ id: "a", title: "Something", kind: "ambient", gm: "In {here}." }] };

function run(state: GameState, ...actions: Action[]): GameState {
  let s = state;
  for (const a of actions) {
    const r = apply(s, a);
    if (!r.ok) throw new Error(`${a.type}: ${r.error}`);
    s = r.state;
  }
  return s;
}

const withAnn = () => run(createGameState("hand"), { type: "createCharacter", by: gm, data: { ...blankCharacter("Ann"), owner: "p1" } });

describe("missions by hand", () => {
  it("a blank mission: sections and objectives written by hand, reordered, removed; issued as usual", () => {
    let s = run(
      withAnn(),
      { type: "newMission", by: gm, title: "Operation Spoon" },
      { type: "addMissionSlot", by: gm, kind: "section", title: "Briefing", value: "Find the spoon." },
      { type: "addMissionSlot", by: gm, kind: "objective", title: "Team", value: "Return with the spoon." },
      { type: "addMissionSlot", by: gm, kind: "objective", title: "Society", value: "Keep the spoon.", visibility: "secret", characterId: "c1", delivery: "later", bait: "Meet me by the vats." },
    );
    expect(assistLevels(s).mission).toBe("help");
    const slots = s.mission!.slots;
    expect(slots.map((x) => x.kind)).toEqual(["section", "section", "objective", "objective", "hook"]);
    expect(slots[4]).toMatchObject({ objectiveId: slots[3]!.id, characterId: "c1", value: "Meet me by the vats." });
    s = run(s, { type: "moveMissionSlot", by: gm, slotId: slots[2]!.id, delta: 1 }, { type: "editMissionSlot", by: gm, slotId: slots[1]!.id, title: "Orders" });
    expect(s.mission!.slots[3]!.title).toBe("Team");
    const r = apply(s, { type: "issueMission", by: gm });
    if (!r.ok) throw new Error(r.error);
    const briefing = r.events.find((e) => e.type === "missionIssued");
    expect(briefing && briefing.type === "missionIssued" && briefing.briefing).toMatchObject({ title: "Operation Spoon", sections: [{ title: "Orders", text: "Find the spoon." }, { title: "Team objectives" }] });
    expect(r.events.find((e) => e.type === "hookSent")).toMatchObject({ text: "Meet me by the vats.", audience: { kind: "players", playerIds: ["p1"] } });
    // Removing the objective takes its bait note with it; briefing objectives can't be added after issue.
    s = run(r.state, { type: "removeMissionSlot", by: gm, slotId: slots[3]!.id });
    expect(s.mission!.slots.some((x) => x.kind === "hook")).toBe(false);
    expect(apply(s, { type: "addMissionSlot", by: gm, kind: "objective", title: "Late", value: "x" }).ok).toBe(false);
  });

  it("Suggest works on hand-written slots from the loaded pack", () => {
    let s = run(withAnn(), { type: "setMissionPack", by: gm, pack }, { type: "newMission", by: gm, title: "" });
    s = run(s, { type: "addMissionSlot", by: gm, kind: "section", title: "Objective" }, { type: "addMissionSlot", by: gm, kind: "objective", title: "Society", visibility: "secret", characterId: "c1", delivery: "later" });
    const [, sec, obj] = s.mission!.slots;
    s = run(s, { type: "rerollMissionSlot", by: gm, slotId: sec!.id }, { type: "rerollMissionSlot", by: gm, slotId: obj!.id });
    expect(s.mission!.slots.map((x) => x.value)).toEqual(["Untitled mission", "Fix the vats.", "Steal a spoon."]);
    expect(apply(s, { type: "addMissionSlot", by: p1, kind: "section", title: "x" }).ok).toBe(false);
  });
});

describe("events and NPCs by hand", () => {
  it("a written event: placed in a room (a marker), or unplaced to run whenever; runs like any other", () => {
    let s = run(withAnn(), { type: "generateSector", by: gm, tables });
    const room = s.sector!.subsectors[0]!.floor!.rooms.find((r) => !r.secret)!;
    s = run(
      s,
      { type: "writeEvent", by: gm, title: "Leak", kind: "obstacle", gm: "The pipe bursts.", players: "Hiss.", where: { at: "room", id: room.id } },
      { type: "writeEvent", by: gm, title: "Call", kind: "computer", gm: "Ann's PDC rings.", players: "Your PDC rings.", characterId: "c1", private: true },
    );
    expect(assistLevels(s).pacing).toBe("help");
    expect(s.events.stocked.s1?.find((e) => e.specId === "hand")).toMatchObject({ title: "Leak", where: { kind: "room", id: room.id } });
    const call = s.events.queued.find((e) => e.title === "Call")!;
    expect(call).toMatchObject({ private: true, characterId: "c1", where: { kind: "anywhere" } });
    const r = apply(s, { type: "runEvent", by: gm, eventId: call.id });
    if (!r.ok) throw new Error(r.error);
    expect(r.events.find((e) => e.type === "eventRan")?.audience).toEqual({ kind: "players", playerIds: ["p1"] });
    expect(r.state.events.queued.some((e) => e.id === call.id)).toBe(false);
    // Works without an event pack; refuses nonsense.
    expect(apply(s, { type: "writeEvent", by: gm, title: "", kind: "ambient", gm: "x" }).ok).toBe(false);
    expect(apply(s, { type: "writeEvent", by: gm, title: "x", kind: "ambient", gm: "x", private: true }).ok).toBe(false);
    expect(s.events.pack).toBeUndefined();
    // Suggest on a written event needs a pack: then it draws one.
    const placed = s.events.stocked.s1!.find((e) => e.specId === "hand")!;
    expect(run(s, { type: "setEventPack", by: gm, pack: events }, { type: "rerollEvent", by: gm, eventId: placed.id }).events.stocked.s1!.find((e) => e.id === placed.id)?.specId).toBe("a");
  });

  it("a blank NPC, filled in by hand or by Suggest per field", () => {
    let s = run(createGameState("npc"), { type: "createNpc", by: gm, kind: "somebody", name: "Vera-O-ABC-1", role: "Clerk", clearance: "orange" });
    expect(s.npcs[0]).toMatchObject({ name: "Vera-O-ABC-1", role: "Clerk", clearance: "orange", quirk: "", quote: "", gear: [] });
    expect(assistLevels(s).people).toBe("help");
    const tables = { names: ["Zed"], roles: [{ id: "clerk", name: "Clerk", clearance: "orange" as const }], quirks: ["Hums."], looks: ["Tall."], plans: ["Lunch."], quotes: ["Hm."], societies: ["Pro Tech"], powers: ["Charm"], kits: { "": ["Pen"] } };
    s = run(s, { type: "rerollNpcField", by: gm, npcId: "n1", field: "quirk", tables });
    expect(s.npcs[0]?.quirk).toBe("Hums.");
  });
});

describe("sectors by hand", () => {
  it("a blank sector; the room-list editor sets rooms and links both ways; the generator lays them out keeping locked rooms", () => {
    let s = run(createGameState("sect"), { type: "newSector", by: gm, tables, subsectors: 2, code: "HND" });
    expect(s.sector).toMatchObject({ code: "HND", current: "s1" });
    expect(s.sector!.subsectors.every((x) => x.roomTypeIds.length === 0 && !x.floor)).toBe(true);
    expect(assistLevels(s).sector).toBe("help");
    s = run(s, { type: "setSubsectorRooms", by: gm, subsectorId: "s1", name: "Vat level", roomTypeIds: ["dorm", "vats", "office"], links: [{ to: "s2", kind: "lift" }], layout: true });
    const sub = s.sector!.subsectors[0]!;
    expect(sub.name).toBe("Vat level");
    expect(s.sector!.subsectors[1]!.links).toEqual([{ to: "s1", kind: "lift" }]);
    expect(sub.floor!.rooms.map((r) => r.typeId).sort()).toEqual(["dorm", "lift", "office", "vats"]);
    // Lock the vats, rename them, re-lay out with one more dorm: the vats stay put.
    const vats = sub.floor!.rooms.find((r) => r.typeId === "vats")!;
    s = run(s, { type: "setRoomLocked", by: gm, subsectorId: "s1", roomId: vats.id, locked: true }, { type: "editRoom", by: gm, subsectorId: "s1", roomId: vats.id, name: "Vat 9", clearance: "yellow" });
    s = run(s, { type: "setSubsectorRooms", by: gm, subsectorId: "s1", roomTypeIds: ["dorm", "dorm", "vats", "office"], layout: true });
    const after = s.sector!.subsectors[0]!.floor!;
    expect(after.rooms.find((r) => r.id === vats.id)).toMatchObject({ x: vats.x, y: vats.y, name: "Vat 9", clearance: "yellow" });
    expect(after.rooms.filter((r) => r.typeId === "dorm")).toHaveLength(2);
    expect(apply(s, { type: "setSubsectorRooms", by: gm, subsectorId: "s1", roomTypeIds: ["nope"], layout: false }).ok).toBe(false);
  });

  it("the grid editor's floor is checked for shape; layout problems are warnings, not refusals", () => {
    let s = run(createGameState("grid"), { type: "generateSector", by: gm, tables });
    const floor = s.sector!.subsectors[0]!.floor!;
    expect(checkFloor(floor)).toEqual([]);
    const [a, b] = floor.rooms;
    const moved = { ...floor, rooms: floor.rooms.map((r) => (r.id === b!.id ? { ...r, x: a!.x, y: a!.y } : r)) };
    expect(checkFloor(moved).some((w) => w.text.includes("overlap"))).toBe(true);
    s = run(s, { type: "setFloor", by: gm, subsectorId: "s1", floor: moved });
    expect(s.sector!.subsectors[0]!.floor!.rooms.find((r) => r.id === b!.id)).toMatchObject({ x: a!.x, y: a!.y });
    expect(assistLevels(s).sector).toBe("help");
    // Shape errors are refused.
    expect(apply(s, { type: "setFloor", by: gm, subsectorId: "s1", floor: { ...floor, rows: floor.rows.slice(1) } }).ok).toBe(false);
    expect(apply(s, { type: "setFloor", by: gm, subsectorId: "s1", floor: { ...floor, rooms: [{ ...a!, typeId: "nope" }] } }).ok).toBe(false);
    // An isolated room is unreachable; a door in mid-air isn't on a wall.
    const lonely = { ...floor, doors: [] };
    expect(checkFloor(lonely).filter((w) => w.text.includes("can't be reached")).length).toBeGreaterThan(0);
    expect(checkFloor({ ...floor, doors: [{ id: "dx", dir: "v" as const, x: 0, y: 0, length: 1, kind: "door" as const }] }).some((w) => w.id === "dx")).toBe(true);
  });

  it("GMs with their own maps turn off scene management: no map reaches the VTT", () => {
    let s = run(createGameState("vtt"), { type: "generateSector", by: gm, tables });
    expect(projectMap(s)).toBeDefined();
    s = run(s, { type: "setVttOptions", by: gm, manageScenes: false });
    expect(projectMap(s)).toBeUndefined();
  });
});

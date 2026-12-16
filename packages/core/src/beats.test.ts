import { describe, expect, it } from "vitest";
import { assistLevels } from "./assist.js";
import { blankCharacter } from "./character.js";
import { apply } from "./engine.js";
import type { EventPack } from "./event.js";
import type { MapTables, RoomType } from "./map.js";
import type { MissionPack } from "./mission.js";
import { createGameState, type GameState } from "./state.js";
import type { Action } from "./types.js";

const gm = { kind: "gm" } as const;
const t = (id: string, extra: Partial<RoomType> = {}): RoomType => ({ id, name: id, tier: "must", clearance: "red", size: [5, 8], vent: true, secret: "never", ...extra });
const tables: MapTables = {
  roomTypes: [
    t("dorm", { count: [3, 3] }),
    t("vats", { name: "Food vats", hub: true, size: [10, 12] }),
    t("office", { clearance: "orange", count: [2, 2] }),
    t("meeting", { secret: "always", size: [4, 5] }),
    t("tube", { link: "transtube" }),
    t("lift", { link: "lift", tier: "should" }),
    t("bulkhead", { link: "bulkhead" }),
  ],
};
const missions: MissionPack = {
  id: "m",
  name: "M",
  grammar: { name: [{ value: "Operation X", weight: 1 }], goal: [{ value: "Fix {place_vats}, then report to {place_office}.", weight: 1 }], twist: [{ value: "The vats are sentient.", weight: 1 }] },
  sections: [
    { title: "Mission name", expr: "{name}", audience: "players" },
    { title: "Objective", expr: "{goal}", audience: "players" },
    { title: "Complication", expr: "{twist}", audience: "gm" },
  ],
};
const events: EventPack = {
  id: "e",
  name: "E",
  grammar: { x: [{ value: "x", weight: 1 }] },
  events: [
    { id: "any", title: "Something happens", kind: "ambient", gm: "In {here}." },
    { id: "rev", title: "The twist", kind: "threat", topics: ["beat_reveal"], gm: "The truth comes out in {here}." },
    { id: "clim", title: "Showdown", kind: "threat", topics: ["beat_climax"], gm: "It all ends in {here}." },
  ],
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

const setup = (...first: Action[]) =>
  run(
    createGameState("beats"),
    ...first,
    { type: "createCharacter", by: gm, data: { ...blankCharacter("Ann"), owner: "p1" } },
    { type: "setEventPack", by: gm, pack: events },
    { type: "generateSector", by: gm, tables },
    { type: "setMissionPack", by: gm, pack: missions },
    { type: "generateMission", by: gm, excludeAi: false, keys: {}, names: ["Zed"], roomNames: {} },
  );

describe("beats (M3 Phase C)", () => {
  it("at Pacing Lead a new mission comes with an outline sized to the session, legs to its places", () => {
    const s = setup();
    const beats = s.mission!.beats!;
    expect(beats.map((b) => b.kind)).toEqual(["alert", "briefing", "outfitting", "leg", "leg", "reveal", "climax", "debriefing"]);
    expect(beats.slice(3, 5).map((b) => b.title)).toEqual(["Leg 1: to the Food vats", "Leg 2: to the office"]);
    expect(beats.find((b) => b.kind === "reveal")?.notes).toBe("The vats are sentient.");
    const total = beats.reduce((n, b) => n + b.minutes, 0);
    expect(Math.abs(total - 180)).toBeLessThanOrEqual(20);
    expect(s.mission!.currentBeat).toBe(0);
  });

  it("advancing follows the phases; the next beat is prepared ahead and made ready (not posted) on arrival", () => {
    let s = run(setup(), { type: "advanceBeat", by: gm }, { type: "advanceBeat", by: gm });
    expect(s.run.phase).toBe("outfitting");
    // The first leg is next: prepared ahead, as an obligation.
    const leg = s.mission!.beats![3]!;
    expect(leg.prepared).toBeDefined();
    const r = apply(s, { type: "advanceBeat", by: gm });
    if (!r.ok) throw new Error(r.error);
    expect(r.events.filter((e) => e.type === "eventRan")).toEqual([]);
    expect(r.events.find((e) => e.type === "runUpdated")?.audience).toEqual({ kind: "all" });
    s = r.state;
    expect(s.run.phase).toBe("mission");
    expect(s.events.drawn?.id).toBe(leg.prepared!.id);
    expect(s.mission!.beats![3]!.prepared).toBeUndefined();
    // Reveal and climax draw their topics.
    s = run(s, { type: "advanceBeat", by: gm });
    expect(s.mission!.beats![5]!.prepared?.specId).toBe("rev");
    s = run(s, { type: "advanceBeat", by: gm });
    expect(s.events.drawn?.specId).toBe("rev");
    expect(s.mission!.beats![6]!.prepared?.specId).toBe("clim");
  });

  it("editing beats is the GM's own plan: Pacing moves to Help and stops preparing; all locked is Quiet", () => {
    let s = setup();
    const [alert, briefing] = s.mission!.beats!;
    s = run(s, { type: "editBeat", by: gm, beatId: briefing!.id, title: "Briefing in the vats", minutes: 20, placeTypeId: "vats" });
    expect(s.mission!.beats![1]).toMatchObject({ title: "Briefing in the vats", minutes: 20, place: { typeId: "vats", label: "Food vats" } });
    expect(assistLevels(s).pacing).toBe("help");
    s = run(s, { type: "advanceBeat", by: gm }, { type: "advanceBeat", by: gm });
    expect(s.mission!.beats![3]!.prepared).toBeUndefined();
    // At Help the GM asks.
    s = run(s, { type: "prepareBeat", by: gm, beatId: s.mission!.beats![3]!.id });
    expect(s.mission!.beats![3]!.prepared).toBeDefined();
    // Add, move, remove.
    s = run(s, { type: "addBeat", by: gm, kind: "leg", afterId: alert!.id, title: "Detour" });
    expect(s.mission!.beats![1]!.title).toBe("Detour");
    expect(s.mission!.currentBeat).toBe(3);
    s = run(s, { type: "moveBeat", by: gm, beatId: s.mission!.beats![1]!.id, delta: 1 });
    expect(s.mission!.beats![2]!.title).toBe("Detour");
    s = run(s, { type: "removeBeat", by: gm, beatId: s.mission!.beats![2]!.id });
    expect(s.mission!.beats!.map((b) => b.title)).not.toContain("Detour");
    s = run(s, ...s.mission!.beats!.map((b): Action => ({ type: "editBeat", by: gm, beatId: b.id, locked: true })));
    expect(assistLevels(s).pacing).toBe("quiet");
    // Re-generating keeps locked beats.
    const before = s.mission!.beats!;
    expect(run(s, { type: "generateBeats", by: gm }).mission!.beats).toEqual(before);
  });

  it("at Help a new mission has no beats until asked; players can't touch beats", () => {
    const s = setup({ type: "setAssist", by: gm, area: "pacing", pin: "help" });
    expect(s.mission!.beats).toBeUndefined();
    const b = run(s, { type: "generateBeats", by: gm });
    expect(b.mission!.beats!.length).toBe(8);
    expect(apply(b, { type: "advanceBeat", by: { kind: "player", playerId: "p1" } }).ok).toBe(false);
  });
});

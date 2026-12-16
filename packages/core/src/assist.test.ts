import { describe, expect, it } from "vitest";
import { assistLevels, floorObligations, nextStops } from "./assist.js";
import { blankCharacter } from "./character.js";
import { apply } from "./engine.js";
import type { MapTables, RoomType } from "./map.js";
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

function run(state: GameState, ...actions: Action[]): GameState {
  let s = state;
  for (const a of actions) {
    const r = apply(s, a);
    if (!r.ok) throw new Error(`${a.type}: ${r.error}`);
    s = r.state;
  }
  return s;
}

describe("assist levels (D24)", () => {
  it("everything leads on an empty game; generated content doesn't count as the GM's own", () => {
    let s = createGameState("a");
    expect(assistLevels(s)).toEqual({ team: "lead", sector: "lead", mission: "lead", pacing: "lead", people: "lead", rulings: "lead" });
    s = run(s, { type: "generateSector", by: gm, tables });
    expect(assistLevels(s).sector).toBe("lead");
  });

  it("hand-building moves an area to Help; I've got this makes it Quiet; pins override", () => {
    let s = run(createGameState("b"), { type: "createCharacter", by: gm, data: blankCharacter("Ann") });
    expect(assistLevels(s).team).toBe("help");
    s = run(s, { type: "generateSector", by: gm, tables });
    const room = s.sector!.subsectors[0]!.floor!.rooms[0]!;
    s = run(s, { type: "setRoomLocked", by: gm, subsectorId: "s1", roomId: room.id, locked: true });
    expect(assistLevels(s).sector).toBe("help");
    s = run(s, { type: "setAssist", by: gm, area: "team", settled: true }, { type: "setAssist", by: gm, area: "people", pin: "quiet" });
    expect(assistLevels(s)).toMatchObject({ team: "quiet", people: "quiet", rulings: "lead" });
    s = run(s, { type: "setAssist", by: gm, area: "team", settled: false }, { type: "setAssist", by: gm, area: "people", pin: null });
    expect(assistLevels(s)).toMatchObject({ team: "help", people: "lead" });
    // Players never move levels.
    const p = apply(s, { type: "setAssist", by: { kind: "player", playerId: "p" }, area: "team", pin: "lead" });
    expect(p.ok).toBe(false);
  });

  it("at Lead the next floors are prepared and become obligations until confirmed or visited", () => {
    let s = run(createGameState("c"), { type: "generateSector", by: gm, tables });
    const next = nextStops(s.sector!);
    expect(next.length).toBeGreaterThan(0);
    expect(next.every((n) => n.floor)).toBe(true);
    const obligations = floorObligations(s);
    expect(obligations.map((o) => o.subsectorId)).toEqual(next.map((n) => n.id));
    s = run(s, { type: "reviewFloor", by: gm, subsectorId: next[0]!.id });
    expect(floorObligations(s).map((o) => o.subsectorId)).not.toContain(next[0]!.id);
    // Moving there: it is visited, and its own next stops are prepared.
    s = run(s, { type: "goToSubsector", by: gm, subsectorId: next[next.length - 1]!.id });
    expect(floorObligations(s).map((o) => o.subsectorId)).not.toContain("s1");
    expect(nextStops(s.sector!).every((n) => n.floor)).toBe(true);
  });

  it("at Help nothing is prepared until asked", () => {
    let s = run(createGameState("d"), { type: "setAssist", by: gm, area: "sector", pin: "help" }, { type: "generateSector", by: gm, tables });
    expect(floorObligations(s)).toEqual([]);
    s = run(s, { type: "prepareFloors", by: gm });
    expect(floorObligations(s).length).toBeGreaterThan(0);
  });

  it("times are settings, validated", () => {
    const s = run(createGameState("e"), { type: "setAssistTimes", by: gm, times: { lull: 5 } });
    expect(s.assist.times).toEqual({ lull: 5, objective: 20, spotlight: 15, session: 180 });
    expect(apply(s, { type: "setAssistTimes", by: gm, times: { lull: 0 } }).ok).toBe(false);
  });
});

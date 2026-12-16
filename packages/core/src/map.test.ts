import { describe, expect, it } from "vitest";
import { apply } from "./engine.js";
import { floorWalls, publicFloor, type Floor, type MapTables, type RoomType } from "./map.js";
import { projectMirror } from "./project.js";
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
const floorOf = (s: GameState, id = s.sector?.current ?? "s1"): Floor => {
  const f = s.sector?.subsectors.find((x) => x.id === id)?.floor;
  if (!f) throw new Error("no floor");
  return f;
};

describe("sector actions (D22)", () => {
  it("generates a sector and its first floor; other floors only when the team goes there (Sector not at Lead)", () => {
    const s = run(createGameState("map"), { type: "setAssist", by: gm, area: "sector", pin: "help" }, { type: "generateSector", by: gm, tables });
    expect(s.sector?.code).toMatch(/^[A-Z]{3}$/);
    const [first, second] = s.sector?.subsectors ?? [];
    expect(first?.floor).toBeDefined();
    expect(second?.floor).toBeUndefined();
    const moved = run(s, { type: "goToSubsector", by: gm, subsectorId: "s2" });
    expect(moved.sector?.current).toBe("s2");
    expect(floorOf(moved, "s2").rooms.length).toBeGreaterThan(0);
    expect(apply(s, { type: "generateSector", by: { kind: "player", playerId: "p" }, tables }).ok).toBe(false);
    expect(apply(s, { type: "generateSector", by: gm, tables: { roomTypes: [t("x")] } }).ok).toBe(false);
  });

  it("re-rolling keeps locked rooms exactly and replaces the rest", () => {
    let s = run(createGameState("lock"), { type: "generateSector", by: gm, tables });
    const keep = floorOf(s).rooms.find((r) => !r.secret);
    if (!keep) throw new Error("no room");
    s = run(s, { type: "setRoomLocked", by: gm, subsectorId: "s1", roomId: keep.id, locked: true }, { type: "rerollFloor", by: gm, subsectorId: "s1" });
    const after = floorOf(s);
    expect(after.rooms).toContainEqual({ ...keep, locked: true });
    expect(after.rooms.filter((r) => r.typeId === keep.typeId).length).toBe(floorOf(run(createGameState("lock"), { type: "generateSector", by: gm, tables })).rooms.filter((r) => r.typeId === keep.typeId).length);
  });

  it("players never get unrevealed secrets; revealing a secret room shows it", () => {
    let s = run(createGameState("secret"), { type: "generateSector", by: gm, tables });
    const f = floorOf(s);
    const secret = f.rooms.find((r) => r.secret);
    if (!secret) throw new Error("expected a secret room");
    const mirror = projectMirror(s, ["p"]);
    const pub = mirror.map?.floors[0]?.floor;
    expect(pub?.rooms.some((r) => r.id === secret.id)).toBe(false);
    expect(pub?.ducts).toEqual([]);
    expect(pub?.doors.some((d) => d.kind === "secret")).toBe(false);
    expect(pub?.rows.join("")).toMatch(/^[ .]*$/);
    expect(JSON.stringify(mirror.views)).not.toContain(secret.id);
    expect(JSON.stringify(pub)).not.toContain("deadzone\":true");
    s = run(s, { type: "revealMapFeature", by: gm, subsectorId: "s1", featureId: secret.id, revealed: true });
    expect(projectMirror(s, []).map?.floors[0]?.floor.rooms.some((r) => r.id === secret.id)).toBe(true);
    expect(apply(s, { type: "revealMapFeature", by: gm, subsectorId: "s1", featureId: f.rooms.find((r) => !r.secret)?.id ?? "", revealed: true }).ok).toBe(false);
  });
});

describe("full scale", () => {
  it("validates population; generates the first chunk with its neighbours, more as the team moves", () => {
    const big: MapTables = { roomTypes: tables.roomTypes.map((r) => (r.id === "dorm" ? { ...r, serves: { citizens: 40 } } : r)) };
    expect(apply(createGameState("f"), { type: "generateSector", by: gm, tables: big, population: 100 }).ok).toBe(false);
    const s = run(createGameState("f"), { type: "generateSector", by: gm, tables: big, population: 2000 });
    const chunks = s.sector?.subsectors ?? [];
    expect(s.sector?.fullScale).toMatchObject({ population: 2000 });
    expect(chunks.length).toBeGreaterThanOrEqual(4);
    const near = (a: (typeof chunks)[0], b: (typeof chunks)[0]) => Math.abs((a.col ?? 0) - (b.col ?? 0)) + Math.abs((a.row ?? 0) - (b.row ?? 0)) <= 1;
    const first = chunks[0]!;
    for (const c of chunks) expect(c.floor !== undefined).toBe(near(c, first));
    const far = chunks.find((c) => !c.floor)!;
    const moved = run(s, { type: "goToSubsector", by: gm, subsectorId: far.id });
    for (const c of moved.sector?.subsectors ?? []) if (near(c, far)) expect(c.floor).toBeDefined();
    expect(projectMirror(moved, []).map?.key).toBe(`${s.sector?.code ?? ""}/full`);
  });
});

describe("walls", () => {
  const floor: Floor = {
    width: 10,
    height: 5,
    // A 2-wide hallway from x=4 to x=7 on rows 1–2; room A at x 1–3.
    rows: ["          ", "    ....  ", "    ....  ", "          ", "          "],
    rooms: [{ id: "r1", typeId: "a", name: "A", x: 1, y: 1, w: 3, h: 3, secret: false, deadzone: false, clearance: "red" }],
    doors: [{ id: "d1", dir: "v", x: 4, y: 1, length: 2, kind: "door" }],
    hallways: [],
    ducts: [],
    revealed: [],
  };

  it("puts walls round every region and a door where the hallway meets the room", () => {
    const walls = floorWalls(floor);
    expect(walls).toContainEqual({ c: [4, 1, 4, 3], door: "door", doorId: "d1" });
    // The room's east side below the door is still wall.
    expect(walls).toContainEqual({ c: [4, 3, 4, 4] });
    // Hallway's far end is closed.
    expect(walls).toContainEqual({ c: [8, 1, 8, 3] });
    expect(walls.some((w) => w.c[0] === 4 && w.c[2] === 4 && w.c[1] === 1 && w.door === undefined)).toBe(false);
  });

  it("an open archway leaves a gap; a hidden secret door is plain wall to players", () => {
    expect(floorWalls({ ...floor, doors: [{ ...floor.doors[0]!, kind: "open" }] }).some((w) => w.c[0] === 4 && w.c[1] === 1 && w.c[3] === 3)).toBe(false);
    const pub = publicFloor({ ...floor, doors: [{ ...floor.doors[0]!, kind: "secret" }] });
    expect(pub.doors).toEqual([]);
    expect(floorWalls(pub)).toContainEqual({ c: [4, 1, 4, 4] });
  });
});

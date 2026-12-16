import { describe, expect, it } from "vitest";
import { apply, createGameState, projectMap, type Action, type GameState, type MapTables, type RoomType } from "@friend-computer/core";
import { GRID, hallRects, partChanges, planScene } from "./scene.js";

const t = (id: string, extra: Partial<RoomType> = {}): RoomType => ({ id, name: id, tier: "must", clearance: "red", size: [5, 8], vent: true, secret: "never", ...extra });
const tables: MapTables = {
  roomTypes: [
    t("dorm", { count: [3, 3], serves: { citizens: 100 } }),
    t("office", { clearance: "orange" }),
    t("meeting", { secret: "always" }),
    t("tube", { link: "transtube" }),
    t("lift", { link: "lift" }),
    t("bulkhead", { link: "bulkhead" }),
  ],
};

function run(seed: string, ...actions: Action[]): GameState {
  let s = createGameState(seed);
  for (const a of actions) {
    const r = apply(s, a);
    if (!r.ok) throw new Error(r.error);
    s = r.state;
  }
  return s;
}
const gm = { kind: "gm" } as const;

describe("Foundry scene plan", () => {
  it("merges hallway cells into rectangles that cover exactly the hallway", () => {
    const rects = hallRects(["  ...  ", "  ...  ", "  .... ", "       "]);
    const cells = new Set<string>();
    for (const r of rects) for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) cells.add(`${String(x)},${String(y)}`);
    expect(cells.size).toBe(10);
    expect(rects).toContainEqual({ x: 2, y: 0, w: 3, h: 2 });
  });

  it("floors mode: scales to the grid, keys the scene to the floor, and never carries a secret", () => {
    const s = run("scene", { type: "generateSector", by: gm, tables });
    const map = projectMap(s);
    if (!map) throw new Error("no map");
    const plan = planScene(map);
    expect(plan.key).toBe(`${s.sector?.code ?? ""}/s1`);
    expect(plan.scene).toMatchObject({ width: map.width * GRID, grid: { size: GRID, distance: 1.5, units: "m" } });
    const part = plan.parts[0]!;
    expect(part.walls.length).toBeGreaterThan(10);
    expect(part.walls.some((w) => w.door === 2)).toBe(false);
    const orange = map.floors[0]!.floor.rooms.some((r) => r.clearance === "orange");
    expect(part.walls.some((w) => w.door === 1 && w.ds === 2)).toBe(orange);
    const text = JSON.stringify(plan);
    for (const r of s.sector?.subsectors[0]?.floor?.rooms.filter((x) => x.secret) ?? []) expect(text).not.toContain(`"${r.name}`);
    expect(planScene(map).parts[0]!.signature).toBe(part.signature);
  });

  it("full scale: one scene for the sector; chunks offset on the grid; moving only writes new chunks", () => {
    const s = run("full", { type: "generateSector", by: gm, tables, population: 3000 });
    const full = s.sector?.fullScale;
    if (!full) throw new Error("not full scale");
    const plan = planScene(projectMap(s)!);
    expect(plan.key).toBe(`${s.sector?.code ?? ""}/full`);
    expect(plan.scene).toMatchObject({ width: full.cols * full.chunkSize * GRID });
    const stored = Object.fromEntries(plan.parts.map((p) => [p.id, p.signature]));
    const far = s.sector!.subsectors.find((c) => !c.floor);
    if (!far) throw new Error("expected an ungenerated chunk");
    const moved = run("full", { type: "generateSector", by: gm, tables, population: 3000 }, { type: "goToSubsector", by: gm, subsectorId: far.id });
    const changes = partChanges(planScene(projectMap(moved)!), stored);
    expect(changes.remove).toEqual([]);
    expect(changes.write.map((p) => p.id)).toContain(far.id);
    expect(changes.write.some((p) => stored[p.id] !== undefined)).toBe(false);
    const placed = projectMap(moved)!.floors.find((f) => f.id === far.id)!;
    const xs = planScene(projectMap(moved)!).parts.find((p) => p.id === far.id)!.walls.flatMap((w) => [(w.c as number[])[0]!, (w.c as number[])[2]!]);
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(placed.x * GRID);
    expect(Math.max(...xs)).toBeLessThanOrEqual((placed.x + full.chunkSize) * GRID);
  });
});

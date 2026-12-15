import { describe, expect, it } from "vitest";
import { apply, createGameState, projectMap, type GameState, type MapTables, type RoomType } from "@friend-computer/core";
import { GRID, hallRects, planScene } from "./scene.js";

const t = (id: string, extra: Partial<RoomType> = {}): RoomType => ({ id, name: id, tier: "must", clearance: "red", size: [5, 8], vent: true, secret: "never", ...extra });
const tables: MapTables = {
  roomTypes: [t("dorm", { count: [3, 3] }), t("office", { clearance: "orange" }), t("meeting", { secret: "always" }), t("tube", { link: "transtube" }), t("lift", { link: "lift" }), t("bulkhead", { link: "bulkhead" })],
};

function sector(seed: string): GameState {
  const r = apply(createGameState(seed), { type: "generateSector", by: { kind: "gm" }, tables });
  if (!r.ok) throw new Error(r.error);
  return r.state;
}

describe("Foundry scene plan", () => {
  it("merges hallway cells into rectangles that cover exactly the hallway", () => {
    const rows = ["  ...  ", "  ...  ", "  .... ", "       "];
    const rects = hallRects(rows);
    const cells = new Set<string>();
    for (const r of rects) for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) cells.add(`${String(x)},${String(y)}`);
    expect(cells.size).toBe(10);
    expect(rects).toContainEqual({ x: 2, y: 0, w: 3, h: 2 });
  });

  it("scales to the grid, keys the scene to the floor, and never carries a secret", () => {
    const s = sector("scene");
    const map = projectMap(s);
    if (!map) throw new Error("no map");
    const plan = planScene(map);
    expect(plan.key).toBe(`${s.sector?.code ?? ""}/s1`);
    expect(plan.scene).toMatchObject({ width: map.floor.width * GRID, grid: { size: GRID, distance: 1.5, units: "m" } });
    expect(plan.walls.length).toBeGreaterThan(10);
    expect(plan.walls.some((w) => w.door === 2)).toBe(false);
    const orange = map.floor.rooms.some((r) => r.clearance === "orange");
    expect(plan.walls.some((w) => w.door === 1 && w.ds === 2)).toBe(orange);
    const text = JSON.stringify(plan);
    for (const r of s.sector?.subsectors[0]?.floor?.rooms.filter((x) => x.secret) ?? []) expect(text).not.toContain(`"${r.name}`);
    expect(planScene(map).signature).toBe(plan.signature);
  });
});

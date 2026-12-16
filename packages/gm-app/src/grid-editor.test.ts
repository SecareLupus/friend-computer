import { describe, expect, it } from "vitest";
import { apply, blankFloor, checkFloor, createGameState, type Floor } from "@friend-computer/core";
import { addDuct, addRoom, doorAt, moveRoom, nearestEdge, paint, removeRoom, resizeFloor, toggleDoor } from "./grid-editor.js";
import { mapTables } from "./map-view.js";

/** A small hand-drawn floor: two rooms joined by a hallway, doors on both walls. */
function drawn(): Floor {
  let f = blankFloor(20, 10);
  f = addRoom(f, { x: 1, y: 1, w: 4, h: 4 }, "redDormitory", "Dorm", "red");
  f = addRoom(f, { x: 12, y: 1, w: 5, h: 5 }, "foodVats", "Vats", "red");
  for (let x = 5; x < 12; x++) f = paint(f, x, 2, ".");
  f = toggleDoor(f, nearestEdge(5.02, 2.5), "door");
  f = toggleDoor(f, nearestEdge(11.97, 2.5), "door");
  return f;
}

describe("grid editor (M3 Phase E)", () => {
  it("nearest edge: vertical near a column line, horizontal near a row line", () => {
    expect(nearestEdge(5.1, 2.5)).toEqual({ dir: "v", x: 5, y: 2 });
    expect(nearestEdge(3.5, 6.9)).toEqual({ dir: "h", x: 3, y: 7 });
  });

  it("a hand-drawn floor: rooms, hallway paint and doors make a floor with no warnings, accepted by the engine", () => {
    const f = drawn();
    expect(f.rows[2]).toBe("     .......        ");
    expect(f.doors.map((d) => [d.dir, d.x, d.y])).toEqual([
      ["v", 5, 2],
      ["v", 12, 2],
    ]);
    expect(checkFloor(f)).toEqual([]);
    let s = createGameState("g");
    for (const a of [
      { type: "newSector" as const, by: { kind: "gm" as const }, tables: mapTables(""), subsectors: 1 },
      { type: "setFloor" as const, by: { kind: "gm" as const }, subsectorId: "s1", floor: f },
    ]) {
      const r = apply(s, a);
      if (!r.ok) throw new Error(r.error);
      s = r.state;
    }
    expect(s.sector?.subsectors[0]?.floor?.rooms.map((r) => r.name)).toEqual(["Dorm", "Vats"]);
  });

  it("doors toggle off, change kind; moving, removing and erasing are reflected in the warnings", () => {
    let f = drawn();
    const e = nearestEdge(5.02, 2.5);
    f = toggleDoor(f, e, "secret");
    expect(doorAt(f, e)?.kind).toBe("secret");
    f = toggleDoor(f, e, "secret");
    expect(doorAt(f, e)).toBeUndefined();
    expect(checkFloor(f).some((w) => w.text.includes("can't be reached"))).toBe(true);
    // Moving keeps rooms on the floor; overlapping is a warning.
    const g = moveRoom(drawn(), "g1", 100, 100);
    expect(g.rooms[0]).toMatchObject({ x: 16, y: 6 });
    expect(checkFloor(moveRoom(drawn(), "g1", 12, 1)).some((w) => w.text.includes("overlap"))).toBe(true);
    expect(paint(drawn(), 6, 2, " ").rows[2]?.[6]).toBe(" ");
    const ducted = addDuct(drawn(), "g1", "g2");
    expect(ducted.ducts[0]).toMatchObject({ from: "g1", to: "g2" });
    expect(ducted.rooms.every((r) => r.vent !== undefined)).toBe(true);
    expect(removeRoom(ducted, "g2").ducts).toEqual([]);
  });

  it("resizing pads with rock and crops", () => {
    const f = resizeFloor(drawn(), 30, 8);
    expect(f.rows).toHaveLength(8);
    expect(f.rows.every((r) => r.length === 30)).toBe(true);
    expect(resizeFloor(drawn(), 2, 2).width).toBe(8);
  });
});

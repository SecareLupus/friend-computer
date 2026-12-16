import { describe, expect, it } from "vitest";
import { apply, createGameState, type GameState } from "@friend-computer/core";
import { markerAt } from "./events-view.js";
import { PERFECT_EDITION_EVENTS, SECTOR_PRESETS } from "@friend-computer/content";
import { mapTables } from "./map-view.js";

const MAP_TABLES = mapTables(SECTOR_PRESETS[0]?.id ?? "");

describe("event markers", () => {
  it("every stocked event on real floors gets a marker on a hallway cell or inside its room", () => {
    for (const seed of ["a", "b", "c", "d", "e"]) {
      let s: GameState = createGameState(seed);
      for (const a of [
        { type: "setEventPack", by: { kind: "gm" }, pack: PERFECT_EDITION_EVENTS },
        { type: "generateSector", by: { kind: "gm" }, tables: MAP_TABLES },
      ] as const) {
        const r = apply(s, a);
        if (!r.ok) throw new Error(r.error);
        s = r.state;
      }
      const floor = s.sector!.subsectors[0]!.floor!;
      for (const e of s.events.stocked.s1 ?? []) {
        const at = markerAt(floor, e);
        expect(at, e.id).toBeDefined();
        const [x, y] = at!;
        if (e.where.kind === "hall") expect(floor.rows[y]?.[x]).toBe(".");
        else {
          const id = e.where.kind === "room" ? e.where.id : "";
          const r = floor.rooms.find((q) => q.id === id)!;
          expect(x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h).toBe(true);
        }
      }
    }
  });
});

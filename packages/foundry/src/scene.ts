import { floorWalls, SQUARE_METRES, type PublicMap } from "@friend-computer/core";
import { SYSTEM_ID } from "./constants.js";

/**
 * Pure planning for the Foundry Scene of the team's current floor (D22). Built only from the
 * public map, so no unrevealed secret ever reaches a Foundry document. Rooms and hallways
 * are filled drawings (V14 keeps backgrounds on levels; drawings need no image upload),
 * walls and doors are Wall documents, revealed ducts are dashed drawings.
 */

export const GRID = 100;
const WALL = { NONE: 0, DOOR: 1, SECRET: 2 } as const;
const DOOR_STATE = { CLOSED: 0, LOCKED: 2 } as const;
const FILL_SOLID = 1;
const FILL_NONE = 0;

export interface ScenePlan {
  /** "<sector code>/<subsector id>": which Scene this is. */
  readonly key: string;
  /** Changes whenever anything visible changes. */
  readonly signature: string;
  readonly scene: Record<string, unknown>;
  readonly walls: readonly Record<string, unknown>[];
  readonly drawings: readonly Record<string, unknown>[];
}

/** FNV-1a, hex. */
export function hash(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}

/** Hallway cells as few rectangles: row runs, merged down while they line up. */
export function hallRects(rows: readonly string[]): { x: number; y: number; w: number; h: number }[] {
  const done: { x: number; y: number; w: number; h: number }[] = [];
  let open = new Map<string, { x: number; y: number; w: number; h: number }>();
  rows.forEach((row, y) => {
    const next = new Map<string, { x: number; y: number; w: number; h: number }>();
    const re = /[^ ]+/g;
    for (let m = re.exec(row); m; m = re.exec(row)) {
      const key = `${String(m.index)}:${String(m[0].length)}`;
      const prev = open.get(key);
      if (prev) {
        prev.h += 1;
        next.set(key, prev);
        open.delete(key);
      } else next.set(key, { x: m.index, y, w: m[0].length, h: 1 });
    }
    done.push(...open.values());
    open = next;
  });
  done.push(...open.values());
  return done;
}

const flags = { [SYSTEM_ID]: { generated: true } };

export function planScene(map: PublicMap): ScenePlan {
  const f = map.floor;
  const key = `${map.sectorCode}/${map.subsectorId}`;
  const signature = hash(JSON.stringify(f));
  const walls = floorWalls(f).map((w) => ({
    c: w.c.map((n) => n * GRID),
    door: w.door === undefined ? WALL.NONE : w.door === "secret" ? WALL.SECRET : WALL.DOOR,
    ds: w.door === "locked" ? DOOR_STATE.LOCKED : DOOR_STATE.CLOSED,
    flags,
  }));
  const rect = (x: number, y: number, w: number, h: number, fill: string, extra: Record<string, unknown> = {}) => ({
    x: x * GRID,
    y: y * GRID,
    shape: { type: "r", width: w * GRID, height: h * GRID },
    fillType: FILL_SOLID,
    fillColor: fill,
    fillAlpha: 1,
    strokeWidth: 0,
    flags,
    ...extra,
  });
  const drawings: Record<string, unknown>[] = [
    ...hallRects(f.rows).map((r) => rect(r.x, r.y, r.w, r.h, "#3a3a3a")),
    ...f.rooms.map((r) =>
      rect(r.x, r.y, r.w, r.h, "#24384f", {
        text: `${r.name}${r.links ? `\n⇄ ${r.links.map((l) => l.to).join(", ")}` : ""}`,
        fontSize: 32,
        textColor: "#dddddd",
      }),
    ),
    ...f.ducts.map((d) => {
      const [x0, y0] = d.points[0] ?? [0, 0];
      return {
        x: (x0 + 0.5) * GRID,
        y: (y0 + 0.5) * GRID,
        shape: { type: "p", points: d.points.flatMap(([x, y]) => [(x - x0) * GRID, (y - y0) * GRID]) },
        fillType: FILL_NONE,
        strokeWidth: 6,
        strokeColor: "#cc66ff",
        strokeAlpha: 0.8,
        flags,
      };
    }),
  ];
  return {
    key,
    signature,
    scene: {
      name: `Sector ${map.sectorCode} — ${map.subsectorName}`,
      width: f.width * GRID,
      height: f.height * GRID,
      padding: 0.05,
      grid: { type: 1, size: GRID, distance: SQUARE_METRES, units: "m" },
      tokenVision: true,
      environment: { globalLight: { enabled: true } },
      flags: { [SYSTEM_ID]: { map: key, signature } },
    },
    walls,
    drawings,
  };
}

import { floorWalls, HALL_COLOUR, roomStyle, SQUARE_METRES, type PlacedFloor, type PublicMap } from "@friend-computer/core";
import { SYSTEM_ID } from "./constants.js";

/**
 * Pure planning for the Foundry Scene of the team's map (D22). Built only from the public
 * map, so no unrevealed secret ever reaches a Foundry document. Rooms and hallways are
 * filled drawings (V14 keeps backgrounds on levels; drawings need no image upload), walls
 * and doors are Wall documents, revealed ducts are dashed drawings.
 *
 * A full-scale sector is one Scene; each generated chunk is a part of it, written and
 * replaced on its own (flagged with its id and a signature), so moving the team only adds
 * the new chunks.
 */

export const GRID = 100;
const WALL = { NONE: 0, DOOR: 1, SECRET: 2 } as const;
const DOOR_STATE = { CLOSED: 0, LOCKED: 2 } as const;
const FILL_SOLID = 1;
const FILL_NONE = 0;
const FILL_PATTERN = 2;

/** Pattern textures shipped with the system (generated from core, M3.6). */
export const patternPath = (id: string) => `systems/${SYSTEM_ID}/assets/patterns/${id}.svg`;

export interface PartPlan {
  /** Floor id: subsector or chunk. */
  readonly id: string;
  /** Changes whenever anything visible in this part changes. */
  readonly signature: string;
  readonly walls: readonly Record<string, unknown>[];
  readonly drawings: readonly Record<string, unknown>[];
}

export interface ScenePlan {
  readonly key: string;
  readonly scene: Record<string, unknown>;
  readonly parts: readonly PartPlan[];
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

export function planPart(p: PlacedFloor): PartPlan {
  const f = p.floor;
  const flags = { [SYSTEM_ID]: { generated: true, part: p.id } };
  const px = (n: number, off: number) => (n + off) * GRID;
  const walls = floorWalls(f).map((w) => ({
    c: [px(w.c[0], p.x), px(w.c[1], p.y), px(w.c[2], p.x), px(w.c[3], p.y)],
    door: w.door === undefined ? WALL.NONE : w.door === "secret" ? WALL.SECRET : WALL.DOOR,
    ds: w.door === "locked" ? DOOR_STATE.LOCKED : DOOR_STATE.CLOSED,
    flags,
  }));
  const rect = (x: number, y: number, w: number, h: number, fill: string, extra: Record<string, unknown> = {}) => ({
    x: px(x, p.x),
    y: px(y, p.y),
    shape: { type: "r", width: w * GRID, height: h * GRID },
    fillType: FILL_SOLID,
    fillColor: fill,
    fillAlpha: 1,
    strokeWidth: 0,
    flags,
    ...extra,
  });
  // Rooms: a dark tone of their clearance's colour, outlined in the colour itself, with the
  // running service group's pattern laid over in the same colour (M3.6). No tile art.
  const rooms = f.rooms.flatMap((r) => {
    const style = roomStyle(r);
    const base = rect(r.x, r.y, r.w, r.h, style.fill, { strokeWidth: 6, strokeColor: style.stroke, strokeAlpha: 0.9 });
    const overlay = style.pattern
      ? [rect(r.x, r.y, r.w, r.h, style.stroke, { fillType: FILL_PATTERN, texture: patternPath(style.pattern), fillAlpha: 0.35 })]
      : [];
    const label = rect(r.x, r.y, r.w, r.h, "#000000", {
      fillType: FILL_NONE,
      text: `${r.name}${r.links ? `\n⇄ ${r.links.map((l) => l.to).join(", ")}` : ""}`,
      fontSize: 32,
      textColor: "#f0f0f0",
    });
    return [base, ...overlay, label];
  });
  const drawings: Record<string, unknown>[] = [
    ...hallRects(f.rows).map((r) => rect(r.x, r.y, r.w, r.h, HALL_COLOUR)),
    ...rooms,
    ...f.ducts.map((d) => {
      const [x0, y0] = d.points[0] ?? [0, 0];
      return {
        x: px(x0 + 0.5, p.x),
        y: px(y0 + 0.5, p.y),
        shape: { type: "p", points: d.points.flatMap(([x, y]) => [(x - x0) * GRID, (y - y0) * GRID]) },
        fillType: FILL_NONE,
        strokeWidth: 6,
        strokeColor: "#cc66ff",
        strokeAlpha: 0.8,
        flags,
      };
    }),
  ];
  return { id: p.id, signature: hash(JSON.stringify(p)), walls, drawings };
}

export function planScene(map: PublicMap): ScenePlan {
  return {
    key: map.key,
    scene: {
      name: map.name,
      width: map.width * GRID,
      height: map.height * GRID,
      padding: 0.05,
      grid: { type: 1, size: GRID, distance: SQUARE_METRES, units: "m" },
      tokenVision: true,
      // Dark behind the map, like the console (M3.6). In V14 the colour lives on the Scene's
      // first Level, so the Scene is created with that Level (Foundry's default id).
      levels: [{ _id: "defaultLevel0000", name: "Floor", background: { color: "#141414" } }],
      initialLevel: "defaultLevel0000",
      environment: { globalLight: { enabled: true } },
      flags: { [SYSTEM_ID]: { map: map.key, parts: {} } },
    },
    parts: map.floors.map(planPart),
  };
}

/** Which parts to write and which to remove, given the signatures stored on the Scene. */
export function partChanges(plan: ScenePlan, stored: Readonly<Record<string, string>>): { write: PartPlan[]; remove: string[] } {
  const live = new Set(plan.parts.map((p) => p.id));
  return {
    write: plan.parts.filter((p) => stored[p.id] !== p.signature),
    remove: Object.keys(stored).filter((id) => !live.has(id)),
  };
}

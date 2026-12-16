import { CLEARANCES, type Clearance } from "./character.js";
import { HALLWAY_WIDTHS, LINK_KINDS, reachableRooms, validMapTables, type Door, type Floor, type FloorLink, type Room, type Sector, type Subsector } from "./map.js";
import { randomSectorCode } from "./random.js";
import { RngCursor } from "./rng.js";
import { relayFloor, secretIds } from "./sector-actions.js";
import type { GameState } from "./state.js";
import type { Action, ContentEventBody } from "./types.js";

/**
 * Building sectors by hand (M3 Phases D–E, D24): a blank sector, the room-list editor (which
 * rooms a subsector has and how it links; the generator lays them out, locked rooms stay
 * put), room edits, and whole-floor edits from the grid editor. Floors are checked and
 * warned about, never refused for layout problems: the GM may want a dead end.
 */

type EditAction = Extract<Action, { type: "newSector" | "setSubsectorRooms" | "editRoom" | "setFloor" }>;

export const MAX_SUBSECTORS = 12;
export const MAX_ROOMS_PER_FLOOR = 120;
export const FLOOR_MIN = 8;
export const FLOOR_MAX = 400;

const withSub = (sector: Sector, sub: Subsector): Sector => ({ ...sector, subsectors: sector.subsectors.map((s) => (s.id === sub.id ? sub : s)) });
const isInt = (v: unknown, lo: number, hi: number): v is number => typeof v === "number" && Number.isInteger(v) && v >= lo && v <= hi;
const isText = (v: unknown, max: number): v is string => typeof v === "string" && v.length <= max;

/** A blank floor: all rock. */
export function blankFloor(width: number, height: number): Floor {
  return { width, height, rows: Array.from({ length: height }, () => " ".repeat(width)), rooms: [], doors: [], hallways: [], ducts: [], revealed: [] };
}

/** Structural check of a GM-supplied floor (shape and types, not layout). */
export function validFloor(f: unknown, roomTypes: Readonly<Record<string, unknown>>): f is Floor {
  const x = f as Partial<Floor>;
  if (typeof x !== "object" || x === null) return false;
  if (!isInt(x.width, FLOOR_MIN, FLOOR_MAX) || !isInt(x.height, FLOOR_MIN, FLOOR_MAX)) return false;
  const { width, height } = x;
  if (!Array.isArray(x.rows) || x.rows.length !== height || !x.rows.every((r) => typeof r === "string" && r.length === width && /^[ .a-z]*$/.test(r))) return false;
  if (!Array.isArray(x.rooms) || x.rooms.length > MAX_ROOMS_PER_FLOOR) return false;
  const ids = new Set<string>();
  const freshId = (id: unknown) => {
    if (!isText(id, 40) || id === "" || ids.has(id)) return false;
    ids.add(id);
    return true;
  };
  for (const r of x.rooms as Partial<Room>[]) {
    if (!freshId(r.id) || !isText(r.typeId, 60) || !Object.prototype.hasOwnProperty.call(roomTypes, r.typeId) || !isText(r.name, 80) || r.name.trim() === "") return false;
    if (!isInt(r.x, 0, width - 1) || !isInt(r.y, 0, height - 1) || !isInt(r.w, 1, width) || !isInt(r.h, 1, height)) return false;
    if (typeof r.secret !== "boolean" || typeof r.deadzone !== "boolean" || !CLEARANCES.includes(r.clearance as Clearance)) return false;
    if (r.vent !== undefined && !(Array.isArray(r.vent) && r.vent.length === 2 && isInt(r.vent[0], 0, width - 1) && isInt(r.vent[1], 0, height - 1))) return false;
    if (r.locked !== undefined && typeof r.locked !== "boolean") return false;
    if (r.links !== undefined && !(Array.isArray(r.links) && r.links.every((l) => isText(l.to, 40) && LINK_KINDS.includes(l.kind)))) return false;
  }
  if (!Array.isArray(x.doors) || x.doors.length > 4000) return false;
  for (const d of x.doors as Partial<Door>[]) {
    if (!freshId(d.id) || (d.dir !== "v" && d.dir !== "h") || !isInt(d.x, 0, width) || !isInt(d.y, 0, height) || !isInt(d.length, 1, 40)) return false;
    if (!["open", "door", "locked", "secret"].includes(d.kind as string) || (d.clearance !== undefined && !CLEARANCES.includes(d.clearance))) return false;
  }
  if (!Array.isArray(x.hallways) || x.hallways.length > 1000) return false;
  for (const h of x.hallways) {
    if (!freshId(h.id) || !Object.prototype.hasOwnProperty.call(HALLWAY_WIDTHS, h.kind) || !isText(h.from, 40) || !isText(h.to, 40) || typeof h.secret !== "boolean") return false;
    if (h.mark !== undefined && !(typeof h.mark === "string" && /^[a-z]$/.test(h.mark))) return false;
  }
  if (!Array.isArray(x.ducts) || x.ducts.length > 200) return false;
  for (const d of x.ducts) {
    if (!freshId(d.id) || !isText(d.from, 40) || !isText(d.to, 40)) return false;
    if (!Array.isArray(d.points) || d.points.length < 2 || d.points.length > 50 || !d.points.every((p: unknown) => Array.isArray(p) && p.length === 2 && isInt(p[0], 0, width) && isInt(p[1], 0, height))) return false;
  }
  return Array.isArray(x.revealed) && x.revealed.every((r) => typeof r === "string");
}

export interface FloorWarning {
  readonly id?: string;
  readonly text: string;
}

/** Layout warnings for the grid editor (D24): they never block a save. */
export function checkFloor(f: Floor): FloorWarning[] {
  const out: FloorWarning[] = [];
  const inside = (r: Room) => r.x + r.w <= f.width && r.y + r.h <= f.height;
  for (const r of f.rooms) if (!inside(r)) out.push({ id: r.id, text: `${r.name} runs off the edge of the floor.` });
  for (let i = 0; i < f.rooms.length; i++) {
    for (let j = i + 1; j < f.rooms.length; j++) {
      const a = f.rooms[i] as Room;
      const b = f.rooms[j] as Room;
      if (a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h) out.push({ id: b.id, text: `${a.name} and ${b.name} overlap.` });
    }
  }
  const regionAt = (x: number, y: number) => {
    const room = f.rooms.find((r) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h);
    if (room) return room.id;
    const ch = f.rows[y]?.[x];
    return ch === undefined || ch === " " ? undefined : ch;
  };
  for (const d of f.doors) {
    for (let i = 0; i < d.length; i++) {
      const [ax, ay, bx, by] = d.dir === "v" ? [d.x - 1, d.y + i, d.x, d.y + i] : [d.x + i, d.y - 1, d.x + i, d.y];
      const a = regionAt(ax, ay);
      const b = regionAt(bx, by);
      if (a === undefined || b === undefined || a === b) {
        out.push({ id: d.id, text: `Door ${d.id} isn't on a wall between two spaces.` });
        break;
      }
    }
  }
  for (const r of f.rooms) {
    if (r.vent && !(r.vent[0] >= r.x && r.vent[0] < r.x + r.w && r.vent[1] >= r.y && r.vent[1] < r.y + r.h)) out.push({ id: r.id, text: `${r.name}'s vent is outside the room.` });
  }
  const ids = new Set(f.rooms.map((r) => r.id));
  for (const d of f.ducts) if (!ids.has(d.from) || !ids.has(d.to)) out.push({ id: d.id, text: `Duct ${d.id} doesn't join two rooms.` });
  if (f.rooms.length > 1) {
    const reached = reachableRooms(f, () => true);
    for (const r of f.rooms) if (!reached.has(r.id)) out.push({ id: r.id, text: `${r.name} can't be reached on foot, even through secret doors.` });
  }
  return out;
}

export function applySectorEdit(state: GameState, action: EditAction): { state: GameState; content: readonly ContentEventBody[] } | string {
  if (action.by.kind !== "gm") return "only the GM maps the sector";
  const gmOnly = { kind: "gm" } as const;
  const mapped = (s: GameState, change: "generated" | "rerolled" | "edited", sector: Sector, subsectorId: string) => ({
    state: s,
    content: [{ type: "mapUpdated" as const, by: action.by, audience: gmOnly, change, sectorCode: sector.code, subsectorId }],
  });
  if (action.type === "newSector") {
    if (!validMapTables(action.tables)) return "invalid room tables";
    if (!isInt(action.subsectors, 1, MAX_SUBSECTORS)) return `1–${String(MAX_SUBSECTORS)} subsectors`;
    if (action.code !== undefined && !/^[A-Z]{3}$/.test(action.code)) return "a sector code is three capital letters";
    const rng = new RngCursor(state.rng);
    const code = action.code ?? randomSectorCode(rng);
    const sector: Sector = {
      code,
      ...(action.tables.preset !== undefined && { presetId: action.tables.preset.id }),
      roomTypes: Object.fromEntries(action.tables.roomTypes.map((t) => [t.id, t])),
      subsectors: Array.from({ length: action.subsectors }, (_, i) => ({ id: `s${String(i + 1)}`, name: `Subsector ${String(i + 1)}`, roomTypeIds: [], links: [] })),
      current: "s1",
    };
    return mapped({ ...state, rng: rng.state, sector }, "generated", sector, "s1");
  }
  const sector = state.sector;
  if (!sector) return "no sector";
  const sub = sector.subsectors.find((s) => s.id === action.subsectorId);
  if (!sub) return `no subsector ${action.subsectorId}`;
  switch (action.type) {
    case "setSubsectorRooms": {
      if (!Array.isArray(action.roomTypeIds) || action.roomTypeIds.length > MAX_ROOMS_PER_FLOOR) return `at most ${String(MAX_ROOMS_PER_FLOOR)} rooms`;
      for (const id of action.roomTypeIds) if (!sector.roomTypes[id]) return `no room type ${id}`;
      if (action.name !== undefined && (!isText(action.name, 80) || action.name.trim() === "")) return "bad name";
      let next = sector;
      let here: Subsector = { ...sub, roomTypeIds: [...action.roomTypeIds], ...(action.name !== undefined && { name: action.name.trim() }) };
      if (action.links !== undefined) {
        if (sector.fullScale) return "full-scale blocks link by their edges";
        const links: FloorLink[] = [];
        for (const l of action.links) {
          if (!LINK_KINDS.includes(l.kind)) return "unknown link kind";
          if (l.to !== "outside" && (l.to === sub.id || !sector.subsectors.some((s) => s.id === l.to))) return `can't link to ${l.to}`;
          if (!links.some((x) => x.to === l.to && x.kind === l.kind)) links.push({ to: l.to, kind: l.kind });
        }
        here = { ...here, links };
        // Links go both ways.
        next = {
          ...next,
          subsectors: next.subsectors.map((s) => {
            if (s.id === sub.id) return s;
            const back = links.filter((l) => l.to === s.id).map((l) => ({ to: sub.id, kind: l.kind }));
            return { ...s, links: [...s.links.filter((l) => l.to !== sub.id), ...back] };
          }),
        };
      }
      next = withSub(next, here);
      if (!action.layout) return mapped({ ...state, sector: next }, "edited", next, sub.id);
      const rng = new RngCursor(state.rng);
      next = withSub(next, relayFloor(rng, next, here));
      return mapped({ ...state, rng: rng.state, sector: next }, "rerolled", next, sub.id);
    }
    case "editRoom": {
      const floor = sub.floor;
      const room = floor?.rooms.find((r) => r.id === action.roomId);
      if (!floor || !room) return `no room ${action.roomId}`;
      if (action.name !== undefined && (!isText(action.name, 80) || action.name.trim() === "")) return "bad name";
      if (action.clearance !== undefined && !CLEARANCES.includes(action.clearance)) return "unknown clearance";
      if (action.typeId !== undefined && !sector.roomTypes[action.typeId]) return `no room type ${action.typeId}`;
      const typeName = sector.roomTypes[room.typeId]?.name;
      const edited: Room = {
        ...room,
        ...(action.typeId !== undefined && { typeId: action.typeId, ...(room.name === typeName && { name: sector.roomTypes[action.typeId]?.name ?? room.name }) }),
        ...(action.name !== undefined && { name: action.name.trim() }),
        ...(action.clearance !== undefined && { clearance: action.clearance }),
        ...(action.secret !== undefined && { secret: action.secret }),
      };
      const nextFloor = { ...floor, rooms: floor.rooms.map((r) => (r.id === room.id ? edited : r)) };
      const s = withSub(sector, { ...sub, floor: { ...nextFloor, revealed: nextFloor.revealed.filter((id) => secretIds(nextFloor).has(id)) } });
      return mapped({ ...state, sector: s }, "edited", s, sub.id);
    }
    case "setFloor": {
      if (!validFloor(action.floor, sector.roomTypes)) return "that floor isn't valid";
      const f = action.floor;
      if (sector.fullScale && (f.width !== sector.fullScale.chunkSize || f.height !== sector.fullScale.chunkSize)) return "full-scale blocks keep their size";
      const floor: Floor = { ...f, revealed: f.revealed.filter((id) => secretIds(f).has(id)) };
      const s = withSub(sector, { ...sub, floor, roomTypeIds: f.rooms.filter((r) => !r.links?.length).map((r) => r.typeId) });
      return mapped({ ...state, sector: s }, "edited", s, sub.id);
    }
  }
}

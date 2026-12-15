import { CLEARANCES, type Clearance } from "./character.js";
import type { RngCursor } from "./rng.js";

/**
 * Sectors as rooms and hallways (D22). A sector is a plan: which room types it has, split
 * across subsectors joined by transtubes, lifts and bulkheads. Each subsector's floor (a
 * Nethack-style rooms-and-hallways map) is generated only when the team goes there.
 *
 * One grid square is 1.5 m. Hallway widths (D22): the average hallway lets two parties pass.
 */

export const ROOM_TIERS = ["must", "should", "might", "rarely"] as const;
export type RoomTier = (typeof ROOM_TIERS)[number];
/** Chance a room type appears in a self-sufficient sector, by tier. */
export const TIER_CHANCE: Record<RoomTier, number> = { must: 1, should: 0.75, might: 0.35, rarely: 0.05 };

export const HALLWAY_WIDTHS = { narrow: 1, standard: 3, busy: 5, concourse: 8 } as const;
export type HallwayKind = keyof typeof HALLWAY_WIDTHS;
export const SQUARE_METRES = 1.5;

export const LINK_KINDS = ["transtube", "lift", "bulkhead"] as const;
export type LinkKind = (typeof LINK_KINDS)[number];

export interface RoomType {
  readonly id: string;
  readonly name: string;
  readonly tier: RoomTier;
  /** Usual clearance to enter; doors into rooms above Red are locked. */
  readonly clearance: Clearance;
  /** Service group abbreviation that runs it, if any. */
  readonly group?: string;
  /** Side lengths in squares, [min, max]. */
  readonly size: readonly [number, number];
  /** How many a sector has when the type appears; default [1, 1]. */
  readonly count?: readonly [number, number];
  /** Has an air-duct vent. */
  readonly vent: boolean;
  readonly secret: "never" | "sometimes" | "always";
  /** Chance the room is a deadzone (p30); default 0.05. */
  readonly deadzone?: number;
  /** Busy: hallways to it tend to be wide. */
  readonly hub?: boolean;
  /** This room joins subsectors (one per subsector that has such a link). */
  readonly link?: LinkKind;
}

/** Reweights the room table: tier overrides (or "never") and count overrides. */
export interface SectorPreset {
  readonly id: string;
  readonly name: string;
  readonly tiers?: Readonly<Record<string, RoomTier | "never">>;
  readonly counts?: Readonly<Record<string, readonly [number, number]>>;
}

export interface MapTables {
  readonly roomTypes: readonly RoomType[];
  readonly preset?: SectorPreset;
}

export interface FloorLink {
  /** Subsector id, or "outside" for the sector bulkhead. */
  readonly to: string;
  readonly kind: LinkKind;
}

export interface Room {
  readonly id: string;
  readonly typeId: string;
  readonly name: string;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly secret: boolean;
  readonly deadzone: boolean;
  readonly clearance: Clearance;
  readonly vent?: readonly [number, number];
  readonly links?: readonly FloorLink[];
  /** GM lock: kept as it is when the floor is re-rolled. */
  readonly locked?: boolean;
}

export type DoorKind = "open" | "door" | "locked" | "secret";

/**
 * An opening on a cell edge. dir "v": the vertical line x, between cells x-1 and x, rows
 * y … y+length-1. dir "h": the horizontal line y, between rows y-1 and y, columns x … .
 */
export interface Door {
  readonly id: string;
  readonly dir: "v" | "h";
  readonly x: number;
  readonly y: number;
  readonly length: number;
  readonly kind: DoorKind;
  readonly clearance?: Clearance;
}

export interface Hallway {
  readonly id: string;
  readonly kind: HallwayKind;
  readonly from: string;
  readonly to: string;
  readonly secret: boolean;
  /** For secret passages: the character used for its cells in `rows`. */
  readonly mark?: string;
}

/** A crawl-only duct between two vents; corner points in cell coordinates. GM-only. */
export interface Duct {
  readonly id: string;
  readonly from: string;
  readonly to: string;
  readonly points: readonly (readonly [number, number])[];
}

export interface Floor {
  readonly width: number;
  readonly height: number;
  /** One string per row: " " rock, "." hallway, "a"–"z" a secret passage. Rooms are their rectangles. */
  readonly rows: readonly string[];
  readonly rooms: readonly Room[];
  readonly doors: readonly Door[];
  readonly hallways: readonly Hallway[];
  readonly ducts: readonly Duct[];
  /** Ids of secret rooms, passages, doors and ducts the GM has shown the players. */
  readonly revealed: readonly string[];
}

export interface Subsector {
  readonly id: string;
  readonly name: string;
  readonly roomTypeIds: readonly string[];
  readonly links: readonly FloorLink[];
  readonly floor?: Floor;
}

export interface Sector {
  readonly code: string;
  readonly presetId?: string;
  /** The room types this sector uses, so floors can be generated later without the tables. */
  readonly roomTypes: Readonly<Record<string, RoomType>>;
  readonly subsectors: readonly Subsector[];
  /** Where the team is. */
  readonly current: string;
}

// --- validation of GM-supplied tables -------------------------------------------------------------

const isSize = (v: unknown, lo: number, hi: number): boolean =>
  Array.isArray(v) && v.length === 2 && v.every((n) => Number.isInteger(n) && n >= lo && n <= hi) && (v[0] as number) <= (v[1] as number);

export function validRoomType(t: unknown): t is RoomType {
  const r = t as Partial<RoomType>;
  return (
    typeof r === "object" &&
    r !== null &&
    typeof r.id === "string" &&
    /^[a-z][A-Za-z0-9]{0,39}$/.test(r.id) &&
    typeof r.name === "string" &&
    r.name.length > 0 &&
    r.name.length <= 60 &&
    ROOM_TIERS.includes(r.tier as RoomTier) &&
    CLEARANCES.includes(r.clearance as Clearance) &&
    (r.group === undefined || (typeof r.group === "string" && r.group.length <= 20)) &&
    isSize(r.size, 3, 30) &&
    (r.count === undefined || isSize(r.count, 1, 6)) &&
    typeof r.vent === "boolean" &&
    ["never", "sometimes", "always"].includes(r.secret as string) &&
    (r.deadzone === undefined || (typeof r.deadzone === "number" && r.deadzone >= 0 && r.deadzone <= 1)) &&
    (r.hub === undefined || typeof r.hub === "boolean") &&
    (r.link === undefined || LINK_KINDS.includes(r.link))
  );
}

export function validMapTables(t: unknown): t is MapTables {
  const m = t as Partial<MapTables>;
  if (typeof m !== "object" || m === null || !Array.isArray(m.roomTypes) || m.roomTypes.length === 0 || m.roomTypes.length > 200) return false;
  if (!m.roomTypes.every(validRoomType)) return false;
  const ids = new Set(m.roomTypes.map((r) => r.id));
  if (ids.size !== m.roomTypes.length) return false;
  for (const kind of LINK_KINDS) {
    if (!m.roomTypes.some((r) => r.link === kind && r.secret === "never")) return false;
  }
  const p = m.preset;
  if (p === undefined) return true;
  return (
    typeof p.id === "string" &&
    typeof p.name === "string" &&
    Object.entries(p.tiers ?? {}).every(([id, tier]) => ids.has(id) && (tier === "never" || ROOM_TIERS.includes(tier))) &&
    Object.entries(p.counts ?? {}).every(([id, c]) => ids.has(id) && isSize(c, 1, 6))
  );
}

// --- the sector plan --------------------------------------------------------------------------------

export const chance = (rng: RngCursor, p: number): boolean => rng.int(0, 999) < Math.round(p * 1000);

/** Room types with the preset applied; "never" types are dropped. */
export function presetTypes(tables: MapTables): RoomType[] {
  const p = tables.preset;
  return tables.roomTypes.flatMap((t) => {
    const tier = p?.tiers?.[t.id] ?? t.tier;
    if (tier === "never") return [];
    const count = p?.counts?.[t.id] ?? t.count;
    return [{ ...t, tier, ...(count !== undefined && { count }) }];
  });
}

/** The rooms a self-sufficient sector has (link rooms aside): every Must, most Should, some Might, rarely a Rarely. */
export function sectorRooms(rng: RngCursor, types: readonly RoomType[]): string[] {
  const out: string[] = [];
  for (const t of types) {
    if (t.link !== undefined || !chance(rng, TIER_CHANCE[t.tier])) continue;
    const [lo, hi] = t.count ?? [1, 1];
    const n = rng.int(lo, hi);
    for (let i = 0; i < n; i++) out.push(t.id);
  }
  return out;
}

/** About eight rooms per subsector; at least two subsectors. */
export const ROOMS_PER_SUBSECTOR = 8;

export function planSector(rng: RngCursor, tables: MapTables, code: string): Sector {
  const types = presetTypes(tables);
  const rooms = sectorRooms(rng, types);
  // Shuffle, then deal round-robin.
  for (let i = rooms.length - 1; i > 0; i--) {
    const j = rng.int(0, i);
    [rooms[i], rooms[j]] = [rooms[j] as string, rooms[i] as string];
  }
  const n = Math.max(2, Math.round(rooms.length / ROOMS_PER_SUBSECTOR));
  const dealt: string[][] = Array.from({ length: n }, () => []);
  rooms.forEach((r, i) => dealt[i % n]?.push(r));
  // A random spanning tree of links, one extra loop when there are three or more.
  const links: FloorLink[][] = Array.from({ length: n }, () => []);
  const join = (a: number, b: number, kind: LinkKind) => {
    links[a]?.push({ to: `s${String(b + 1)}`, kind });
    links[b]?.push({ to: `s${String(a + 1)}`, kind });
  };
  for (let i = 1; i < n; i++) join(i, rng.int(0, i - 1), i === 1 || chance(rng, 0.7) ? "transtube" : "lift");
  if (n >= 3) {
    const a = rng.int(0, n - 1);
    const b = (a + rng.int(1, n - 1)) % n;
    if (!links[a]?.some((l) => l.to === `s${String(b + 1)}`)) join(a, b, "lift");
  }
  links[rng.int(0, n - 1)]?.push({ to: "outside", kind: "bulkhead" });
  const byId = Object.fromEntries(types.map((t) => [t.id, t]));
  // Link rooms come from the base table even if a preset dropped them.
  for (const t of tables.roomTypes) if (t.link !== undefined && byId[t.id] === undefined) byId[t.id] = t;
  return {
    code,
    ...(tables.preset !== undefined && { presetId: tables.preset.id }),
    roomTypes: byId,
    subsectors: dealt.map((ids, i) => ({ id: `s${String(i + 1)}`, name: `Subsector ${String(i + 1)}`, roomTypeIds: ids, links: links[i] ?? [] })),
    current: "s1",
  };
}

/** The room type that serves a link kind. */
export function linkRoomType(sector: Pick<Sector, "roomTypes">, kind: LinkKind): RoomType | undefined {
  return Object.values(sector.roomTypes).find((t) => t.link === kind && t.secret === "never");
}

// --- what players may see ---------------------------------------------------------------------------

/** The floor with every unrevealed secret removed; revealed secret doors become plain doors. GM-only details stripped. */
export function publicFloor(f: Floor): Floor {
  const shown = new Set(f.revealed);
  const hiddenRooms = f.rooms.filter((r) => r.secret && !shown.has(r.id));
  const hiddenMarks = new Set(f.hallways.filter((h) => h.secret && !shown.has(h.id) && h.mark !== undefined).map((h) => h.mark as string));
  const inHidden = (x: number, y: number) => hiddenRooms.some((r) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h);
  const rows = f.rows.map((row, y) =>
    [...row].map((ch, x) => (hiddenMarks.has(ch) ? " " : ch !== " " && ch !== "." && inHidden(x, y) ? " " : ch)).join(""),
  );
  const visible = (d: Door) => {
    if (d.kind === "secret" && !shown.has(d.id)) return false;
    // A door that only leads into something hidden is a wall.
    return regionsOf({ ...f, rows }, d, hiddenRooms).every((r) => r !== undefined);
  };
  return {
    width: f.width,
    height: f.height,
    rows,
    rooms: f.rooms
      .filter((r) => !r.secret || shown.has(r.id))
      .map(({ locked: _l, deadzone: _d, vent: _v, ...r }) => (void [_l, _d, _v], { ...r, secret: false, deadzone: false })),
    doors: f.doors.filter(visible).map((d) => (d.kind === "secret" ? { ...d, kind: "door" as const } : d)),
    hallways: f.hallways.filter((h) => !h.secret || shown.has(h.id)).map((h) => ({ ...h, secret: false })),
    ducts: f.ducts.filter((d) => shown.has(d.id)),
    revealed: [],
  };
}

/** Region of a cell: a room id, "." for hallways, a passage mark, or undefined for rock. */
export function regionAt(f: Pick<Floor, "rows" | "rooms">, x: number, y: number, hidden: readonly Room[] = []): string | undefined {
  const room = f.rooms.find((r) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h);
  if (room) return hidden.includes(room) ? undefined : room.id;
  const ch = f.rows[y]?.[x];
  return ch === undefined || ch === " " ? undefined : ch;
}

function regionsOf(f: Pick<Floor, "rows" | "rooms">, d: Door, hidden: readonly Room[]): (string | undefined)[] {
  const [ax, ay, bx, by] = d.dir === "v" ? [d.x - 1, d.y, d.x, d.y] : [d.x, d.y - 1, d.x, d.y];
  return [regionAt(f, ax, ay, hidden), regionAt(f, bx, by, hidden)];
}

/** Edge keys a door covers: "v:x:y" / "h:x:y". */
export function doorEdges(d: Door): string[] {
  return Array.from({ length: d.length }, (_, i) => (d.dir === "v" ? `v:${String(d.x)}:${String(d.y + i)}` : `h:${String(d.x + i)}:${String(d.y)}`));
}

/** Rooms reachable on foot from the first non-secret room, through non-secret doors. */
export function reachableRooms(f: Floor, through: (k: DoorKind) => boolean = (k) => k !== "secret"): Set<string> {
  const open = new Set<string>();
  for (const d of f.doors) if (through(d.kind)) for (const e of doorEdges(d)) open.add(e);
  const start = f.rooms.find((r) => !r.secret);
  const seen = new Set<number>();
  const rooms = new Set<string>();
  if (!start) return rooms;
  const stack = [start.y * f.width + start.x];
  seen.add(stack[0] as number);
  while (stack.length > 0) {
    const i = stack.pop() as number;
    const x = i % f.width;
    const y = Math.floor(i / f.width);
    const here = regionAt(f, x, y);
    if (here === undefined) continue;
    if (!here.startsWith(".") && f.rooms.some((r) => r.id === here)) rooms.add(here);
    for (const [nx, ny, edge] of [
      [x + 1, y, `v:${String(x + 1)}:${String(y)}`],
      [x - 1, y, `v:${String(x)}:${String(y)}`],
      [x, y + 1, `h:${String(x)}:${String(y + 1)}`],
      [x, y - 1, `h:${String(x)}:${String(y)}`],
    ] as const) {
      if (nx < 0 || ny < 0 || nx >= f.width || ny >= f.height) continue;
      const j = ny * f.width + nx;
      if (seen.has(j)) continue;
      const there = regionAt(f, nx, ny);
      if (there === undefined) continue;
      if (there !== here && !open.has(edge)) continue;
      seen.add(j);
      stack.push(j);
    }
  }
  return rooms;
}

// --- walls for a VTT ------------------------------------------------------------------------------

export interface WallSegment {
  /** Grid-line coordinates (multiply by the grid size for pixels). */
  readonly c: readonly [number, number, number, number];
  readonly door?: Exclude<DoorKind, "open">;
  readonly doorId?: string;
}

/**
 * Walls on every cell edge between different regions (rock, a room, the hallways, a passage),
 * except where a door is; doors become door segments, open archways leave a gap. Runs merged.
 */
export function floorWalls(f: Floor): WallSegment[] {
  const doorAt = new Map<string, Door>();
  for (const d of f.doors) for (const e of doorEdges(d)) doorAt.set(e, d);
  const out: WallSegment[] = [];
  const region = (x: number, y: number) => regionAt(f, x, y);
  // Vertical lines.
  for (let x = 0; x <= f.width; x++) {
    let start = -1;
    for (let y = 0; y <= f.height; y++) {
      const wall = y < f.height && region(x - 1, y) !== region(x, y) && !doorAt.has(`v:${String(x)}:${String(y)}`);
      if (wall && start < 0) start = y;
      if (!wall && start >= 0) {
        out.push({ c: [x, start, x, y] });
        start = -1;
      }
    }
  }
  // Horizontal lines.
  for (let y = 0; y <= f.height; y++) {
    let start = -1;
    for (let x = 0; x <= f.width; x++) {
      const wall = x < f.width && region(x, y - 1) !== region(x, y) && !doorAt.has(`h:${String(x)}:${String(y)}`);
      if (wall && start < 0) start = x;
      if (!wall && start >= 0) {
        out.push({ c: [start, y, x, y] });
        start = -1;
      }
    }
  }
  for (const d of f.doors) {
    if (d.kind === "open") continue;
    out.push({
      c: d.dir === "v" ? [d.x, d.y, d.x, d.y + d.length] : [d.x, d.y, d.x + d.length, d.y],
      door: d.kind,
      doorId: d.id,
    });
  }
  return out;
}

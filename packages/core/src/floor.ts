import { CLEARANCES } from "./character.js";
import {
  chance,
  HALLWAY_WIDTHS,
  reachableRooms,
  type Door,
  type DoorKind,
  type Duct,
  type Floor,
  type FloorLink,
  type Hallway,
  type HallwayKind,
  type Room,
  type RoomType,
  type Anchor,
} from "./map.js";
import type { RngCursor } from "./rng.js";

/**
 * Rooms-and-hallways floor generator (D22), after Nethack: place rectangular rooms, join
 * them with a spanning tree plus a few loops, route each hallway around other rooms, then
 * add secret passages, secret doors and an air-duct network. Everything draws from the
 * game's seeded RNG, so a floor replays from the action log.
 */

export interface FloorRequest {
  /** Room types to place, one entry per room. */
  readonly rooms: readonly { readonly typeId: string; readonly links?: readonly FloorLink[] }[];
  readonly types: Readonly<Record<string, RoomType>>;
  /** Locked rooms from a previous roll: kept exactly. */
  readonly fixed?: readonly Room[];
  /** Full scale: a square chunk of exactly this many squares, with hallways leaving at the anchors. */
  readonly size?: number;
  readonly anchors?: readonly Anchor[];
}

/** Gap kept between rooms, in squares: room for a busy hallway and its walls. */
const MARGIN = 6;
const MAX_PASSAGES = 26;

type Pt = readonly [number, number];
type Rect = Pick<Room, "x" | "y" | "w" | "h">;

const inRect = (r: Rect, x: number, y: number) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h;
const centre = (r: Rect): Pt => [r.x + Math.floor(r.w / 2), r.y + Math.floor(r.h / 2)];
const gapOk = (a: Rect, b: Rect, gap: number) =>
  a.x + a.w + gap <= b.x || b.x + b.w + gap <= a.x || a.y + a.h + gap <= b.y || b.y + b.h + gap <= a.y;

/** Brush offsets for a hallway of width w: cells lo below to hi above the centre line. */
const span = (w: number): [number, number] => {
  const lo = Math.floor((w - 1) / 2);
  return [lo, w - 1 - lo];
};

class MinHeap {
  #k: number[] = [];
  #v: number[] = [];
  get size() {
    return this.#k.length;
  }
  push(key: number, val: number) {
    const k = this.#k;
    const v = this.#v;
    k.push(key);
    v.push(val);
    let i = k.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if ((k[p] as number) <= key) break;
      k[i] = k[p] as number;
      v[i] = v[p] as number;
      i = p;
    }
    k[i] = key;
    v[i] = val;
  }
  pop(): number {
    const k = this.#k;
    const v = this.#v;
    const top = v[0] as number;
    const lk = k.pop() as number;
    const lv = v.pop() as number;
    if (k.length > 0) {
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        if (l >= k.length) break;
        const r = l + 1;
        const c = r < k.length && (k[r] as number) < (k[l] as number) ? r : l;
        if ((k[c] as number) >= lk) break;
        k[i] = k[c] as number;
        v[i] = v[c] as number;
        i = c;
      }
      k[i] = lk;
      v[i] = lv;
    }
    return top;
  }
}

const DIRS: readonly Pt[] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

export function generateFloor(rng: RngCursor, req: FloorRequest): Floor {
  const fixed = req.fixed ?? [];
  // --- sizes and secrecy ---------------------------------------------------------------------
  const wanted = req.rooms.map((r) => {
    const t = req.types[r.typeId];
    if (!t) throw new RangeError(`unknown room type ${r.typeId}`);
    const a = rng.int(t.size[0], t.size[1]);
    const b = rng.int(t.size[0], t.size[1]);
    const secret = r.links === undefined && (t.secret === "always" || (t.secret === "sometimes" && chance(rng, 0.4)));
    return { t, w: a, h: b, secret, links: r.links };
  });
  const area = [...wanted, ...fixed].reduce((s, r) => s + (r.w + MARGIN) * (r.h + MARGIN), 0);
  let width = Math.max(Math.ceil(Math.sqrt(area * 2.2 * (4 / 3))), ...fixed.map((r) => r.x + r.w + 2));
  let height = Math.max(Math.ceil((width * 3) / 4), ...fixed.map((r) => r.y + r.h + 2));
  for (const r of wanted) {
    width = Math.max(width, r.w + 2 * MARGIN);
    height = Math.max(height, r.h + 2 * MARGIN);
  }
  const chunk = req.size !== undefined;
  if (req.size !== undefined) {
    width = req.size;
    height = req.size;
  }
  // Chunks keep rooms clear of the edges, where the crossings come in.
  const edgeGap = chunk ? MARGIN : 2;

  // --- placement (largest first; grow the map if crowded) ------------------------------------
  const order = wanted.map((r, i) => i).sort((a, b) => (wanted[b] as (typeof wanted)[0]).w * (wanted[b] as (typeof wanted)[0]).h - (wanted[a] as (typeof wanted)[0]).w * (wanted[a] as (typeof wanted)[0]).h);
  let placed: (Rect | undefined)[] = [];
  for (let attempt = 0; ; attempt++) {
    placed = [];
    let ok = true;
    for (const i of order) {
      const r = wanted[i] as (typeof wanted)[0];
      let spot: Rect | undefined;
      for (let k = 0; k < 400 && !spot; k++) {
        const c = { x: rng.int(edgeGap, width - r.w - edgeGap), y: rng.int(edgeGap, height - r.h - edgeGap), w: r.w, h: r.h };
        if ([...fixed, ...placed].every((o) => o === undefined || gapOk(o, c, MARGIN))) spot = c;
      }
      if (!spot) {
        ok = false;
        break;
      }
      placed[i] = spot;
    }
    if (ok) break;
    if (attempt > 20) throw new Error("could not place the rooms");
    if (chunk) {
      // A chunk can't grow: shrink the largest rooms that didn't fit instead.
      for (const i of order) {
        const r = wanted[i] as (typeof wanted)[0];
        if (placed[i] === undefined) {
          r.w = Math.max(r.t.size[0] > 4 ? 4 : r.t.size[0], r.w - 2);
          r.h = Math.max(r.t.size[0] > 4 ? 4 : r.t.size[0], r.h - 2);
        }
      }
      continue;
    }
    width = Math.ceil(width * 1.15);
    height = Math.ceil(height * 1.15);
  }

  let nextRoom = Math.max(0, ...fixed.map((r) => Number(r.id.slice(1)) || 0)) + 1;
  const rooms: Room[] = [...fixed];
  wanted.forEach((r, i) => {
    const p = placed[i] as Rect;
    const deadzone = chance(rng, r.secret ? 0.8 : (r.t.deadzone ?? 0.05));
    const vent = r.t.vent || r.secret ? ([p.x + rng.int(0, p.w - 1), p.y + rng.int(0, p.h - 1)] as const) : undefined;
    rooms.push({
      id: `r${String(nextRoom++)}`,
      typeId: r.t.id,
      name: r.t.name,
      ...p,
      secret: r.secret,
      deadzone,
      clearance: r.t.clearance,
      ...(r.t.group !== undefined && { group: r.t.group }),
      ...(vent !== undefined && { vent }),
      ...(r.links !== undefined && r.links.length > 0 && { links: r.links }),
    });
  });

  // --- grid and routing ----------------------------------------------------------------------
  const grid: string[][] = Array.from({ length: height }, () => Array.from({ length: width }, () => " "));
  const roomAt = (x: number, y: number) => rooms.find((r) => inRect(r, x, y));
  const regionAt = (x: number, y: number): string | undefined => {
    const room = roomAt(x, y);
    if (room) return room.id;
    const ch = grid[y]?.[x];
    return ch === undefined || ch === " " ? undefined : ch;
  };
  const edges = new Map<string, { kind: DoorKind; room: string | undefined; clearance?: (typeof CLEARANCES)[number] }>();
  const hallways: Hallway[] = [];
  let nextHall = 1;

  const doorKindFor = (room: Room | undefined, hall: HallwayKind): DoorKind => {
    if (hall === "busy" || hall === "concourse") return "open";
    return room !== undefined && CLEARANCES.indexOf(room.clearance) > CLEARANCES.indexOf("red") ? "locked" : "door";
  };

  /** Carve a centre line with a square brush; record openings where it crosses between regions. */
  const carve = (line: readonly Pt[], w: number, mark: string, kindAt: (a: string | undefined, b: string | undefined) => DoorKind, edge = 1) => {
    const [lo, hi] = span(w);
    for (const [x, y] of line) {
      for (let dy = -lo; dy <= hi; dy++) {
        for (let dx = -lo; dx <= hi; dx++) {
          const cx = x + dx;
          const cy = y + dy;
          if (cx < edge || cy < edge || cx >= width - edge || cy >= height - edge || roomAt(cx, cy)) continue;
          const row = grid[cy] as string[];
          if (row[cx] === " ") row[cx] = mark;
        }
      }
    }
    for (let i = 1; i < line.length; i++) {
      const [ax, ay] = line[i - 1] as Pt;
      const [bx, by] = line[i] as Pt;
      const ra = regionAt(ax, ay);
      const rb = regionAt(bx, by);
      if (ra === rb || ra === undefined || rb === undefined) continue;
      const kind = kindAt(ra, rb);
      const roomRec = rooms.find((r) => r.id === ra || r.id === rb);
      const room = roomRec?.id;
      for (let o = -lo; o <= hi; o++) {
        const [px, py, qx, qy, key] =
          ax !== bx
            ? [ax, ay + o, bx, by + o, `v:${String(Math.max(ax, bx))}:${String(ay + o)}`]
            : [ax + o, ay, bx + o, by, `h:${String(ax + o)}:${String(Math.max(ay, by))}`];
        const p = regionAt(px, py);
        const q = regionAt(qx, qy);
        if (p === undefined || q === undefined || p === q || !((p === ra && q === rb) || (p === rb && q === ra))) continue;
        const prev = edges.get(key);
        if (prev && (prev.kind === "open" || kind === "secret")) continue;
        edges.set(key, { kind, room, ...(kind === "locked" && roomRec && { clearance: roomRec.clearance }) });
      }
    }
  };

  /** Cheapest centre line from start to any goal; straight lines preferred, existing hallways reused. */
  const route = (start: Pt, goal: (x: number, y: number) => boolean, passable: (x: number, y: number) => boolean, hallCost: number): Pt[] | undefined => {
    const n = width * height;
    const dist = new Float64Array(n * 4).fill(Infinity);
    const prev = new Int32Array(n * 4).fill(-1);
    const heap = new MinHeap();
    const s = start[1] * width + start[0];
    for (let d = 0; d < 4; d++) {
      dist[s * 4 + d] = 0;
      heap.push(0, s * 4 + d);
    }
    while (heap.size > 0) {
      const st = heap.pop();
      const cell = st >> 2;
      const dir = st & 3;
      const x = cell % width;
      const y = (cell - x) / width;
      const here = dist[st] as number;
      if (goal(x, y)) {
        const path: Pt[] = [];
        for (let c = st; c >= 0; c = prev[c] as number) {
          const ci = c >> 2;
          path.push([ci % width, Math.floor(ci / width)]);
        }
        return path.reverse();
      }
      for (let nd = 0; nd < 4; nd++) {
        const [dx, dy] = DIRS[nd] as Pt;
        const nx = x + dx;
        const ny = y + dy;
        if (!passable(nx, ny)) continue;
        const step = (grid[ny]?.[nx] === "." ? hallCost : 10) + (nd === dir ? 0 : 40);
        const ns = (ny * width + nx) * 4 + nd;
        if (here + step < (dist[ns] as number)) {
          dist[ns] = here + step;
          prev[ns] = st;
          heap.push(here + step, ns);
        }
      }
    }
    return undefined;
  };

  /** A door point on the side of room a facing b, and the stub line out to clear space. */
  const exitFrom = (a: Room, toward: Pt, w: number, stubLen: number): { line: Pt[]; side: Pt } | undefined => {
    const [cx, cy] = centre(a);
    const dx = toward[0] - cx;
    const dy = toward[1] - cy;
    const sides: Pt[] = Math.abs(dx) >= Math.abs(dy) ? [[Math.sign(dx) || 1, 0], [0, Math.sign(dy) || 1]] : [[0, Math.sign(dy) || 1], [Math.sign(dx) || 1, 0]];
    const [lo, hi] = span(w);
    for (const [sx, sy] of sides) {
      const along = sx !== 0 ? a.h : a.w;
      if (along < w + 2) continue;
      const t = rng.int((sx !== 0 ? a.y : a.x) + lo + 1, (sx !== 0 ? a.y : a.x) + along - 2 - hi);
      const edge: Pt = sx > 0 ? [a.x + a.w - 1, t] : sx < 0 ? [a.x, t] : sy > 0 ? [t, a.y + a.h - 1] : [t, a.y];
      const line: Pt[] = [edge];
      for (let k = 1; k <= stubLen; k++) line.push([edge[0] + sx * k, edge[1] + sy * k]);
      return { line, side: [sx, sy] };
    }
    return undefined;
  };

  const brushClear = (x: number, y: number, w: number, avoid: readonly Rect[]) => {
    const [lo, hi] = span(w);
    if (x - lo < 1 || y - lo < 1 || x + hi >= width - 1 || y + hi >= height - 1) return false;
    return avoid.every((r) => x + hi < r.x || x - lo >= r.x + r.w || y + hi < r.y || y - lo >= r.y + r.h);
  };

  const connect = (a: Room, b: Room, kind: HallwayKind): boolean => {
    const kinds = (Object.keys(HALLWAY_WIDTHS) as HallwayKind[]).filter((k) => HALLWAY_WIDTHS[k] <= HALLWAY_WIDTHS[kind]).reverse();
    for (const k of kinds) {
      const w = HALLWAY_WIDTHS[k];
      const ea = exitFrom(a, centre(b), w, w + 1);
      const eb = exitFrom(b, centre(a), w, w + 1);
      if (!ea || !eb) continue;
      const avoid = rooms;
      const startA = ea.line[ea.line.length - 1] as Pt;
      const endB = eb.line[eb.line.length - 1] as Pt;
      if (!brushClear(startA[0], startA[1], w, avoid) || !brushClear(endB[0], endB[1], w, avoid)) continue;
      const path = route(startA, (x, y) => x === endB[0] && y === endB[1], (x, y) => brushClear(x, y, w, avoid), 6);
      if (!path) continue;
      const line = [...ea.line, ...path.slice(1), ...[...eb.line].reverse().slice(1)];
      carve(line, w, ".", (ra, rb) => doorKindFor(rooms.find((r) => r.id === ra || r.id === rb), k));
      hallways.push({ id: `h${String(nextHall++)}`, kind: k, from: a.id, to: b.id, secret: false });
      return true;
    }
    return false;
  };

  // --- hallways between the ordinary rooms: spanning tree + loops ---------------------------------
  const normal = rooms.filter((r) => !r.secret);
  const typeOf = (r: Room) => req.types[r.typeId];
  const pickKind = (a: Room, b: Room): HallwayKind => {
    const roll = rng.int(1, 100);
    if (typeOf(a)?.hub === true || typeOf(b)?.hub === true) return roll <= 25 ? "concourse" : roll <= 60 ? "busy" : "standard";
    return roll <= 15 ? "narrow" : roll <= 85 ? "standard" : "busy";
  };
  const dist = (a: Room, b: Room) => {
    const [ax, ay] = centre(a);
    const [bx, by] = centre(b);
    return Math.abs(ax - bx) + Math.abs(ay - by);
  };
  const inTree = new Set<string>(normal[0] ? [normal[0].id] : []);
  const pairs: [Room, Room][] = [];
  while (inTree.size < normal.length) {
    let best: [Room, Room] | undefined;
    for (const a of normal) {
      if (!inTree.has(a.id)) continue;
      for (const b of normal) if (!inTree.has(b.id) && (!best || dist(a, b) < dist(best[0], best[1]))) best = [a, b];
    }
    if (!best) break;
    inTree.add(best[1].id);
    pairs.push(best);
  }
  const loops = Math.max(1, Math.round(normal.length * 0.2));
  for (let i = 0; i < loops && normal.length > 2; i++) {
    const a = normal[rng.int(0, normal.length - 1)] as Room;
    const near = normal.filter((b) => b !== a && !pairs.some(([p, q]) => (p === a && q === b) || (p === b && q === a))).sort((p, q) => dist(a, p) - dist(a, q));
    if (near.length === 0) continue;
    const b = near[rng.int(0, Math.min(1, near.length - 1))];
    if (b) pairs.push([a, b]);
  }
  for (const [a, b] of pairs) {
    if (!connect(a, b, pickKind(a, b))) connect(a, b, "narrow");
  }

  // --- chunk edges: each crossing runs from the edge to the nearest ordinary room ---------------
  const borderDoors: Door[] = [];
  for (const anchor of req.anchors ?? []) {
    const w = HALLWAY_WIDTHS[anchor.kind];
    const [lo] = span(w);
    const inward: Pt = anchor.side === "west" ? [1, 0] : anchor.side === "east" ? [-1, 0] : anchor.side === "north" ? [0, 1] : [0, -1];
    const edgeCell: Pt =
      anchor.side === "west" ? [0, anchor.at] : anchor.side === "east" ? [width - 1, anchor.at] : anchor.side === "north" ? [anchor.at, 0] : [anchor.at, height - 1];
    const stub: Pt[] = Array.from({ length: w + 2 }, (_, k) => [edgeCell[0] + inward[0] * k, edgeCell[1] + inward[1] * k] as Pt);
    const end = stub[stub.length - 1] as Pt;
    const target = normal.slice().sort((p, q) => {
      const [px, py] = centre(p);
      const [qx, qy] = centre(q);
      return Math.abs(px - end[0]) + Math.abs(py - end[1]) - (Math.abs(qx - end[0]) + Math.abs(qy - end[1]));
    })[0];
    if (!target) continue;
    let joined = false;
    for (const k of [anchor.kind, "standard", "narrow"] as HallwayKind[]) {
      const kw = HALLWAY_WIDTHS[k];
      const ex = exitFrom(target, end, kw, kw + 1);
      if (!ex) continue;
      const exEnd = ex.line[ex.line.length - 1] as Pt;
      if (!brushClear(exEnd[0], exEnd[1], kw, rooms)) continue;
      const path = route(end, (x, y) => x === exEnd[0] && y === exEnd[1], (x, y) => (x === end[0] && y === end[1]) || brushClear(x, y, kw, rooms), 6);
      if (!path) continue;
      carve(stub, w, ".", () => "open", 0);
      carve([...path, ...[...ex.line].reverse().slice(1)], kw, ".", (ra, rb) => doorKindFor(rooms.find((r) => r.id === ra || r.id === rb), k));
      hallways.push({ id: `h${String(nextHall++)}`, kind: anchor.kind, from: target.id, to: `edge:${anchor.side}`, secret: false });
      joined = true;
      break;
    }
    if (!joined) continue;
    const along = anchor.at - lo;
    borderDoors.push(
      anchor.side === "west"
        ? { id: "", dir: "v", x: 0, y: along, length: w, kind: "open" }
        : anchor.side === "east"
          ? { id: "", dir: "v", x: width, y: along, length: w, kind: "open" }
          : anchor.side === "north"
            ? { id: "", dir: "h", x: along, y: 0, length: w, kind: "open" }
            : { id: "", dir: "h", x: along, y: height, length: w, kind: "open" },
    );
  }

  // --- secret passages: into secret rooms, and the odd shortcut between ordinary rooms -----------
  let nextMark = 0;
  const secretPassage = (from: Room, to: Room | undefined, intoSecretRoom: boolean): boolean => {
    if (nextMark >= MAX_PASSAGES) return false;
    const nearest = to ?? normal.filter((r) => r !== from).sort((p, q) => dist(from, p) - dist(from, q))[0];
    if (!nearest) return false;
    const ex = exitFrom(from, centre(nearest), 1, 2);
    if (!ex) return false;
    const start = ex.line[ex.line.length - 1] as Pt;
    if (regionAt(start[0], start[1]) !== undefined) return false;
    const isTarget = (x: number, y: number) => {
      const r = regionAt(x, y);
      if (r === undefined) return false;
      if (to) return r === to.id;
      return r === "." || normal.some((n) => n.id === r);
    };
    const path = route(
      start,
      (x, y) => DIRS.some(([dx, dy]) => isTarget(x + dx, y + dy)),
      (x, y) => x >= 1 && y >= 1 && x < width - 1 && y < height - 1 && regionAt(x, y) === undefined,
      10,
    );
    if (!path) return false;
    const last = path[path.length - 1] as Pt;
    const [dx, dy] = DIRS.find(([ddx, ddy]) => isTarget(last[0] + ddx, last[1] + ddy)) as Pt;
    const mark = String.fromCharCode(97 + nextMark++);
    const line = [...ex.line, ...path.slice(1), [last[0] + dx, last[1] + dy] as Pt];
    const id = `h${String(nextHall++)}`;
    carve(line, 1, mark, (ra, rb) => {
      const other = ra === mark ? rb : ra;
      return intoSecretRoom && other === from.id ? "door" : "secret";
    });
    hallways.push({ id, kind: "narrow", from: from.id, to: to?.id ?? ".", secret: true, mark });
    return true;
  };
  for (const s of rooms.filter((r) => r.secret)) {
    // Some secret rooms are reached only by the ducts.
    if (chance(rng, 0.7)) secretPassage(s, undefined, true);
  }
  const shortcuts = rng.int(0, Math.min(2, Math.floor(normal.length / 4)));
  for (let i = 0; i < shortcuts && normal.length > 1; i++) {
    const a = normal[rng.int(0, normal.length - 1)] as Room;
    const b = normal.filter((r) => r !== a).sort((p, q) => dist(a, p) - dist(a, q))[0];
    if (b) secretPassage(a, b, false);
  }

  // --- doors from the recorded openings: merge runs on the same line with the same kind ----------
  const doors: Door[] = [];
  const keys = [...edges.keys()].map((k) => {
    const [dir, xs, ys] = k.split(":") as ["v" | "h", string, string];
    return { k, dir, x: Number(xs), y: Number(ys) };
  });
  keys.sort((p, q) => (p.dir === q.dir ? (p.dir === "v" ? p.x - q.x || p.y - q.y : p.y - q.y || p.x - q.x) : p.dir < q.dir ? -1 : 1));
  let nextDoor = 1;
  for (const e of keys) {
    const info = edges.get(e.k);
    if (!info) continue;
    const last = doors[doors.length - 1];
    if (
      last &&
      last.dir === e.dir &&
      last.kind === info.kind &&
      (e.dir === "v" ? last.x === e.x && last.y + last.length === e.y : last.y === e.y && last.x + last.length === e.x)
    ) {
      doors[doors.length - 1] = { ...last, length: last.length + 1 };
      continue;
    }
    doors.push({ id: `d${String(nextDoor++)}`, dir: e.dir, x: e.x, y: e.y, length: 1, kind: info.kind, ...(info.clearance !== undefined && { clearance: info.clearance }) });
  }

  // --- ducts: a network over the vents (secret rooms always have one) -----------------------------
  const vents = rooms.filter((r) => r.vent !== undefined);
  const ducts: Duct[] = [];
  const linked = new Set<string>(vents[0] ? [vents[0].id] : []);
  let nextDuct = 1;
  while (linked.size < vents.length) {
    let best: [Room, Room] | undefined;
    for (const a of vents) {
      if (!linked.has(a.id)) continue;
      for (const b of vents) if (!linked.has(b.id) && (!best || dist(a, b) < dist(best[0], best[1]))) best = [a, b];
    }
    if (!best) break;
    const [a, b] = best;
    const va = a.vent as Pt;
    const vb = b.vent as Pt;
    linked.add(b.id);
    ducts.push({ id: `v${String(nextDuct++)}`, from: a.id, to: b.id, points: [va, chance(rng, 0.5) ? [vb[0], va[1]] : [va[0], vb[1]], vb] });
  }

  for (const d of borderDoors) doors.push({ ...d, id: `d${String(nextDoor++)}` });
  let floor: Floor = { width, height, rows: grid.map((r) => r.join("")), rooms, doors, hallways, ducts, revealed: [] };

  // --- a few ordinary doors become secret, where the room keeps another way in -------------------
  const before = reachableRooms(floor).size;
  for (const d of floor.doors) {
    if (d.kind !== "door" || !chance(rng, 0.08)) continue;
    const trial: Floor = { ...floor, doors: floor.doors.map((o) => (o === d ? { ...o, kind: "secret" as const } : o)) };
    if (reachableRooms(trial).size === before) floor = trial;
  }
  return floor;
}

/** The rooms a subsector's floor needs: its room types plus one room per link kind. */
export function floorRequestFor(
  sub: { readonly roomTypeIds: readonly string[]; readonly links: readonly FloorLink[]; readonly anchors?: readonly Anchor[] },
  types: Readonly<Record<string, RoomType>>,
  fixed: readonly Room[] = [],
  chunkSize?: number,
): FloorRequest {
  const rooms: { typeId: string; links?: FloorLink[] }[] = [];
  const kinds = [...new Set(sub.links.map((l) => l.kind))];
  for (const kind of kinds) {
    const t = Object.values(types).find((x) => x.link === kind && x.secret === "never");
    if (t && !fixed.some((r) => r.typeId === t.id)) rooms.push({ typeId: t.id, links: sub.links.filter((l) => l.kind === kind) });
  }
  const left = [...sub.roomTypeIds];
  for (const r of fixed) {
    const i = left.indexOf(r.typeId);
    if (i >= 0) left.splice(i, 1);
  }
  for (const id of left) rooms.push({ typeId: id });
  return { rooms, types, fixed, ...(chunkSize !== undefined && { size: chunkSize, anchors: sub.anchors ?? [] }) };
}

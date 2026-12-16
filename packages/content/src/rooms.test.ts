import { describe, expect, it } from "vitest";
import {
  floorRequestFor,
  generateFloor,
  planFullSector,
  planSector,
  populationByClearance,
  presetTypes,
  reachableRooms,
  RngCursor,
  seedRng,
  validMapTables,
  type Floor,
  type HallwayKind,
} from "@friend-computer/core";
import { ROOM_TYPES, SECTOR_PRESETS } from "./index.js";

const overlaps = (f: Floor) =>
  f.rooms.some((a) => f.rooms.some((b) => a !== b && a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h));

describe("room table and presets", () => {
  it("are valid map tables, with every preset", () => {
    expect(validMapTables({ roomTypes: ROOM_TYPES })).toBe(true);
    for (const preset of SECTOR_PRESETS) expect(validMapTables({ roomTypes: ROOM_TYPES, preset })).toBe(true);
  });

  it("keeps high-clearance housing rare in the default sector and absent above Blue", () => {
    const red = presetTypes({ roomTypes: ROOM_TYPES, preset: SECTOR_PRESETS[0] });
    for (const t of red.filter((r) => ["green", "blue"].includes(r.clearance) && r.group === undefined)) expect(t.tier).toBe("rarely");
    expect(red.some((r) => r.id === "indigoHighRise" || r.id === "violetEstate")).toBe(false);
  });
});

describe("sector generator (property checks over many seeds)", () => {
  const SEEDS = 40;

  it("every sector has every Must room across its subsectors, and links that join them all", () => {
    for (let i = 0; i < SEEDS; i++) {
      const preset = SECTOR_PRESETS[i % SECTOR_PRESETS.length];
      const tables = { roomTypes: ROOM_TYPES, ...(preset !== undefined && { preset }) };
      const sector = planSector(new RngCursor(seedRng(`must${String(i)}`)), tables, "ABC");
      const present = new Set(sector.subsectors.flatMap((s) => s.roomTypeIds));
      for (const s of sector.subsectors) for (const l of s.links) present.add(ROOM_TYPES.find((t) => t.link === l.kind)?.id ?? "");
      for (const t of presetTypes(tables).filter((r) => r.tier === "must")) expect(present, `${t.id} (seed ${String(i)})`).toContain(t.id);
      // Links form one connected graph.
      const seen = new Set(["s1"]);
      for (let grew = true; grew; ) {
        grew = false;
        for (const s of sector.subsectors) {
          if (!seen.has(s.id)) continue;
          for (const l of s.links) {
            if (l.to !== "outside" && !seen.has(l.to)) {
              seen.add(l.to);
              grew = true;
            }
          }
        }
      }
      expect(seen.size).toBe(sector.subsectors.length);
      expect(sector.subsectors.filter((s) => s.links.some((l) => l.to === "outside"))).toHaveLength(1);
    }
  });

  it("floors: no overlaps, every ordinary room reachable on foot, secret rooms reachable by secret door or duct; standard hallways most common", () => {
    const widths: Partial<Record<HallwayKind, number>> = {};
    for (let i = 0; i < SEEDS; i++) {
      const rng = new RngCursor(seedRng(`floor${String(i)}`));
      const sector = planSector(rng, { roomTypes: ROOM_TYPES }, "ABC");
      const sub = sector.subsectors[0];
      if (!sub) throw new Error("no subsector");
      const f = generateFloor(rng, floorRequestFor(sub, sector.roomTypes));
      expect(overlaps(f)).toBe(false);
      expect(reachableRooms(f).size).toBe(f.rooms.filter((r) => !r.secret).length);
      const any = reachableRooms(f, () => true);
      for (const r of f.rooms.filter((x) => x.secret)) expect(any.has(r.id) || f.ducts.some((d) => d.from === r.id || d.to === r.id)).toBe(true);
      for (const kind of new Set(sub.links.map((l) => l.kind))) expect(f.rooms.some((r) => r.links?.some((l) => l.kind === kind))).toBe(true);
      for (const h of f.hallways) if (!h.secret) widths[h.kind] = (widths[h.kind] ?? 0) + 1;
    }
    const standard = widths.standard ?? 0;
    for (const [k, n] of Object.entries(widths)) if (k !== "standard") expect(standard).toBeGreaterThan(n);
  });

  it("is reproducible from the seed", () => {
    const make = () => {
      const rng = new RngCursor(seedRng("same"));
      const sector = planSector(rng, { roomTypes: ROOM_TYPES }, "ABC");
      return generateFloor(rng, floorRequestFor(sector.subsectors[0]!, sector.roomTypes));
    };
    expect(make()).toEqual(make());
  });
});

describe("full scale (D22)", () => {
  it("sizes rooms by population: twice the citizens, about twice the dormitories", () => {
    const count = (pop: number, id: string) =>
      planFullSector(new RngCursor(seedRng("cap")), { roomTypes: ROOM_TYPES }, "ABC", pop).subsectors.flatMap((c) => c.roomTypeIds).filter((r) => r === id).length;
    const people = populationByClearance(4000);
    expect(count(4000, "redDormitory")).toBe(Math.ceil(people.red / 30));
    expect(count(8000, "infraredHousing")).toBeGreaterThan(count(4000, "infraredHousing"));
    expect(count(4000, "messHall")).toBeGreaterThan(5);
  });

  it("chunks: every room placed, everything reachable, and each crossing appears on both sides of its edge", () => {
    const rng = new RngCursor(seedRng("chunks"));
    const sector = planFullSector(rng, { roomTypes: ROOM_TYPES, preset: SECTOR_PRESETS[0] }, "ABC", 2500);
    const fs = sector.fullScale!;
    const floors = new Map(sector.subsectors.map((c) => [c.id, generateFloor(rng, floorRequestFor(c, sector.roomTypes, [], fs.chunkSize))]));
    const open = new Set<string>();
    for (const c of sector.subsectors) {
      const f = floors.get(c.id)!;
      expect(f.width).toBe(fs.chunkSize);
      expect(f.rooms).toHaveLength(c.roomTypeIds.length);
      expect(reachableRooms(f).size).toBe(f.rooms.filter((r) => !r.secret).length);
      // Border openings in sector coordinates.
      for (const d of f.doors.filter((x) => x.kind === "open" && (x.dir === "v" ? x.x === 0 || x.x === fs.chunkSize : x.y === 0 || x.y === fs.chunkSize))) {
        const gx = d.x + c.col! * fs.chunkSize;
        const gy = d.y + c.row! * fs.chunkSize;
        const key = `${d.dir}:${String(gx)}:${String(gy)}:${String(d.length)}`;
        if (open.has(key)) open.delete(key);
        else open.add(key);
      }
    }
    expect([...open]).toEqual([]);
  });
});

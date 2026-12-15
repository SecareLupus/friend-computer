import { floorRequestFor, generateFloor } from "./floor.js";
import { planSector, validMapTables, type Floor, type Sector, type Subsector } from "./map.js";
import { randomSectorCode } from "./random.js";
import { RngCursor } from "./rng.js";
import type { GameState } from "./state.js";
import type { Action, ContentEventBody } from "./types.js";

/** Sector and floor actions (D22). GM only; every roll draws from the game RNG. */
type SectorAction = Extract<
  Action,
  { type: "generateSector" | "clearSector" | "goToSubsector" | "rerollFloor" | "setRoomLocked" | "revealMapFeature" }
>;

export interface SectorStep {
  readonly state: GameState;
  readonly content: readonly ContentEventBody[];
}

const withSub = (sector: Sector, sub: Subsector): Sector => ({ ...sector, subsectors: sector.subsectors.map((s) => (s.id === sub.id ? sub : s)) });

function rollFloor(rng: RngCursor, sector: Sector, sub: Subsector): Subsector {
  const fixed = sub.floor?.rooms.filter((r) => r.locked === true) ?? [];
  return { ...sub, floor: generateFloor(rng, floorRequestFor(sub, sector.roomTypes, fixed)) };
}

/** Ids the GM can reveal: secret rooms, passages, secret doors, ducts. */
export function secretIds(f: Floor): Set<string> {
  return new Set([
    ...f.rooms.filter((r) => r.secret).map((r) => r.id),
    ...f.hallways.filter((h) => h.secret).map((h) => h.id),
    ...f.doors.filter((d) => d.kind === "secret").map((d) => d.id),
    ...f.ducts.map((d) => d.id),
  ]);
}

export function applySectorAction(state: GameState, action: SectorAction): SectorStep | string {
  if (action.by.kind !== "gm") return "only the GM maps the sector";
  const gmOnly = { kind: "gm" } as const;
  if (action.type === "generateSector") {
    if (!validMapTables(action.tables)) return "invalid room tables";
    const rng = new RngCursor(state.rng);
    const planned = planSector(rng, action.tables, randomSectorCode(rng));
    const first = planned.subsectors[0];
    if (!first) return "empty sector";
    const sector = withSub(planned, rollFloor(rng, planned, first));
    return {
      state: { ...state, rng: rng.state, sector },
      content: [{ type: "mapUpdated", by: action.by, audience: gmOnly, change: "generated", sectorCode: sector.code, subsectorId: first.id }],
    };
  }
  const sector = state.sector;
  if (!sector) return "no sector";
  if (action.type === "clearSector") {
    const { sector: _s, ...rest } = state;
    void _s;
    return { state: rest, content: [{ type: "mapUpdated", by: action.by, audience: gmOnly, change: "cleared", sectorCode: sector.code, subsectorId: sector.current }] };
  }
  const sub = sector.subsectors.find((s) => s.id === action.subsectorId);
  if (!sub) return `no subsector ${action.subsectorId}`;
  switch (action.type) {
    case "goToSubsector": {
      const rng = new RngCursor(state.rng);
      const ready = sub.floor ? sub : rollFloor(rng, sector, sub);
      const next = { ...withSub(sector, ready), current: sub.id };
      return {
        state: { ...state, rng: rng.state, sector: next },
        content: [{ type: "mapUpdated", by: action.by, audience: { kind: "all" }, change: "moved", sectorCode: sector.code, subsectorId: sub.id, subsectorName: sub.name }],
      };
    }
    case "rerollFloor": {
      const rng = new RngCursor(state.rng);
      return {
        state: { ...state, rng: rng.state, sector: withSub(sector, rollFloor(rng, sector, sub)) },
        content: [{ type: "mapUpdated", by: action.by, audience: gmOnly, change: "rerolled", sectorCode: sector.code, subsectorId: sub.id }],
      };
    }
    case "setRoomLocked": {
      const floor = sub.floor;
      if (!floor?.rooms.some((r) => r.id === action.roomId)) return `no room ${action.roomId}`;
      const rooms = floor.rooms.map((r) => {
        if (r.id !== action.roomId) return r;
        const { locked: _l, ...rest } = r;
        void _l;
        return action.locked ? { ...rest, locked: true } : rest;
      });
      return {
        state: { ...state, sector: withSub(sector, { ...sub, floor: { ...floor, rooms } }) },
        content: [{ type: "mapUpdated", by: action.by, audience: gmOnly, change: "locked", sectorCode: sector.code, subsectorId: sub.id }],
      };
    }
    case "revealMapFeature": {
      const floor = sub.floor;
      if (!floor || !secretIds(floor).has(action.featureId)) return `nothing secret called ${action.featureId}`;
      const revealed = action.revealed ? [...new Set([...floor.revealed, action.featureId])] : floor.revealed.filter((id) => id !== action.featureId);
      return {
        state: { ...state, sector: withSub(sector, { ...sub, floor: { ...floor, revealed } }) },
        content: [{ type: "mapUpdated", by: action.by, audience: gmOnly, change: "revealed", sectorCode: sector.code, subsectorId: sub.id }],
      };
    }
  }
}

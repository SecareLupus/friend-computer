import { floorRequestFor, generateFloor } from "./floor.js";
import { MAX_POPULATION, MIN_POPULATION, planFullSector, planSector, validMapTables, type Floor, type Sector, type Subsector } from "./map.js";
import { randomSectorCode } from "./random.js";
import { nextStops } from "./assist.js";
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

/** Lay out a subsector's floor again from its room list, keeping locked rooms. */
export const relayFloor = (rng: RngCursor, sector: Sector, sub: Subsector): Subsector => rollFloor(rng, sector, sub);

function rollFloor(rng: RngCursor, sector: Sector, sub: Subsector): Subsector {
  const fixed = sub.floor?.rooms.filter((r) => r.locked === true) ?? [];
  return { ...sub, floor: generateFloor(rng, floorRequestFor(sub, sector.roomTypes, fixed, sector.fullScale?.chunkSize)) };
}

/** Generate the floors of the team's next stops that have none yet (assist: Lead, or on request). */
export function prepareNextFloors(state: GameState): GameState {
  const sector = state.sector;
  if (!sector) return state;
  const rng = new RngCursor(state.rng);
  let next = sector;
  let changed = false;
  for (const s of nextStops(sector)) {
    if (s.floor) continue;
    next = withSub(next, rollFloor(rng, next, s));
    changed = true;
  }
  return changed ? { ...state, rng: rng.state, sector: next } : state;
}

/** Full scale: the chunk and its four neighbours, so the team can see past each crossing. */
export function chunksAround(sector: Sector, sub: Subsector): Subsector[] {
  if (!sector.fullScale || sub.col === undefined || sub.row === undefined) return [sub];
  const { col, row } = sub;
  return sector.subsectors.filter((s) => s.col !== undefined && s.row !== undefined && Math.abs(s.col - col) + Math.abs(s.row - row) <= 1);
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
    const population = action.population;
    if (population !== undefined && (!Number.isInteger(population) || population < MIN_POPULATION || population > MAX_POPULATION)) {
      return `population must be ${String(MIN_POPULATION)}–${String(MAX_POPULATION)}`;
    }
    const rng = new RngCursor(state.rng);
    const code = randomSectorCode(rng);
    const planned = population === undefined ? planSector(rng, action.tables, code) : planFullSector(rng, action.tables, code, population);
    const first = planned.subsectors[0];
    if (!first) return "empty sector";
    let sector = planned;
    for (const s of chunksAround(planned, first)) sector = withSub(sector, rollFloor(rng, sector, s));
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
      let next: Sector = { ...sector, current: sub.id };
      for (const s of chunksAround(sector, sub)) if (!s.floor) next = withSub(next, rollFloor(rng, next, s));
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

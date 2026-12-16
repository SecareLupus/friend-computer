import type { Sector, Subsector } from "./map.js";
import type { GameState } from "./state.js";
import type { Action, ContentEventBody } from "./types.js";

/**
 * GM assist (M3, D24). The engine's initiative runs opposite to the GM's confidence, per
 * area. Auto reads confidence from what the GM has built by hand in each area: nothing
 * yet → Lead; something → Help; "I've got this" → Quiet. Generated content the GM has not
 * touched doesn't count as the GM's own, so Quick start leaves the engine leading.
 * Pins override Auto. Pure; derived from state, so replays agree.
 */

export const AREAS = ["team", "sector", "mission", "pacing", "people", "rulings"] as const;
export type Area = (typeof AREAS)[number];
export const AREA_LABELS: Record<Area, string> = {
  team: "Team",
  sector: "Sector",
  mission: "Mission",
  pacing: "Pacing",
  people: "People",
  rulings: "Rulings",
};

export const LEVELS = ["lead", "help", "quiet"] as const;
export type Level = (typeof LEVELS)[number];
export const LEVEL_LABELS: Record<Level, string> = { lead: "Lead", help: "Help", quiet: "Quiet" };

/** Console clock settings, in minutes (D24 defaults). */
export interface AssistTimes {
  readonly lull: number;
  readonly objective: number;
  readonly spotlight: number;
  readonly session: number;
}

export interface AssistState {
  readonly pins: Readonly<Partial<Record<Area, Level>>>;
  /** Areas the GM has said "I've got this" about. */
  readonly settled: readonly Area[];
  /** Areas where the GM has built or edited something by hand. */
  readonly touched: readonly Area[];
  readonly times: AssistTimes;
  /** Upcoming floors the GM has confirmed (obligations done). */
  readonly reviewed: readonly string[];
  /** Floors the team has been on (no longer upcoming). */
  readonly visited: readonly string[];
}

export const DEFAULT_TIMES: AssistTimes = { lull: 10, objective: 20, spotlight: 15, session: 180 };
export const FIRST_ASSIST: AssistState = { pins: {}, settled: [], touched: [], times: DEFAULT_TIMES, reviewed: [], visited: [] };

/** What Auto would say for an area, ignoring pins. */
export function autoLevel(state: GameState, area: Area): Level {
  const a = state.assist;
  if (a.settled.includes(area)) return "quiet";
  if (area === "mission" && state.mission && state.mission.slots.length > 0 && state.mission.slots.every((s) => s.locked)) return "quiet";
  const beats = state.mission?.beats;
  if (area === "pacing" && beats && beats.length > 0 && beats.every((b) => b.locked)) return "quiet";
  return a.touched.includes(area) ? "help" : "lead";
}

export function assistLevels(state: GameState): Record<Area, Level> {
  const out = {} as Record<Area, Level>;
  for (const area of AREAS) out[area] = state.assist.pins[area] ?? autoLevel(state, area);
  return out;
}

/** Which area a GM action builds in by hand, if any. Generating on request doesn't count. */
export function touchedBy(action: Action): Area | undefined {
  if (action.by.kind !== "gm") return undefined;
  switch (action.type) {
    case "createCharacter":
    case "updateCharacter":
      return "team";
    case "setRoomLocked":
    case "newSector":
    case "setSubsectorRooms":
    case "editRoom":
    case "setFloor":
      return "sector";
    case "editMissionSlot":
    case "newMission":
    case "addMissionSlot":
    case "removeMissionSlot":
    case "moveMissionSlot":
      return "mission";
    case "editEvent":
    case "writeEvent":
    case "editBeat":
    case "addBeat":
    case "removeBeat":
    case "moveBeat":
      return "pacing";
    case "editNpc":
    case "createNpc":
      return "people";
    default:
      return undefined;
  }
}

/** Track hand-building and the team's whereabouts after a successful action. */
export function trackAssist(state: GameState, action: Action): GameState {
  let a = state.assist;
  const area = touchedBy(action);
  if (area && !a.touched.includes(area)) a = { ...a, touched: [...a.touched, area] };
  const here = state.sector?.current;
  const key = here !== undefined && state.sector ? `${state.sector.code}:${here}` : undefined;
  if (key !== undefined && !a.visited.includes(key)) a = { ...a, visited: [...a.visited, key].slice(-500) };
  return a === state.assist ? state : { ...state, assist: a };
}

// --- upcoming floors (the first obligation) ---------------------------------------------------------

/** Subsectors the team can reach next: linked subsectors (floors) or neighbouring blocks (full scale). */
export function nextStops(sector: Sector): Subsector[] {
  const sub = sector.subsectors.find((s) => s.id === sector.current);
  if (!sub) return [];
  if (sector.fullScale && sub.col !== undefined && sub.row !== undefined) {
    const { col, row } = sub;
    return sector.subsectors.filter((s) => s.col !== undefined && s.row !== undefined && Math.abs(s.col - col) + Math.abs(s.row - row) === 1);
  }
  const ids = new Set(sub.links.map((l) => l.to));
  return sector.subsectors.filter((s) => ids.has(s.id));
}

export interface FloorObligation {
  readonly subsectorId: string;
  readonly name: string;
  /** How the team would get there. */
  readonly via: string;
}

/** Generated floors the team may reach next that the GM has not confirmed or visited. */
export function floorObligations(state: GameState): FloorObligation[] {
  const sector = state.sector;
  if (!sector) return [];
  const here = sector.subsectors.find((s) => s.id === sector.current);
  return nextStops(sector)
    .filter((s) => s.floor && !state.assist.reviewed.includes(`${sector.code}:${s.id}`) && !state.assist.visited.includes(`${sector.code}:${s.id}`))
    .map((s) => ({ subsectorId: s.id, name: s.name, via: here?.links.find((l) => l.to === s.id)?.kind ?? "next block" }));
}

// --- actions ----------------------------------------------------------------------------------------

type AssistAction = Extract<Action, { type: "setAssist" | "setAssistTimes" | "reviewFloor" }>;

export function applyAssistAction(state: GameState, action: AssistAction): { state: GameState; content: readonly ContentEventBody[] } | string {
  if (action.by.kind !== "gm") return "only the GM sets assist levels";
  const a = state.assist;
  const done = (next: typeof a, change: string) => ({ state: { ...state, assist: next }, content: [{ type: "assistUpdated" as const, by: action.by, audience: { kind: "gm" } as const, change }] });
  switch (action.type) {
    case "setAssist": {
      if (!AREAS.includes(action.area)) return "unknown area";
      let next = a;
      if (action.pin !== undefined) {
        if (action.pin !== null && !LEVELS.includes(action.pin)) return "unknown level";
        const pins = Object.fromEntries(Object.entries(a.pins).filter(([k]) => k !== action.area));
        next = { ...next, pins: action.pin === null ? pins : { ...pins, [action.area]: action.pin } };
      }
      if (action.settled !== undefined) {
        const settled = a.settled.filter((x) => x !== action.area);
        next = { ...next, settled: action.settled ? [...settled, action.area] : settled };
      }
      return done(next, "levels");
    }
    case "setAssistTimes": {
      const t = { ...a.times, ...action.times };
      for (const v of Object.values(t)) if (!Number.isInteger(v) || v < 1 || v > 1000) return "times are whole minutes, 1–1000";
      return done({ ...a, times: t }, "times");
    }
    case "reviewFloor": {
      const sector = state.sector;
      if (!sector?.subsectors.some((s) => s.id === action.subsectorId && s.floor)) return `no generated floor ${action.subsectorId}`;
      const key = `${sector.code}:${action.subsectorId}`;
      return done({ ...a, reviewed: a.reviewed.includes(key) ? a.reviewed : [...a.reviewed, key].slice(-500) }, "reviewed");
    }
  }
}

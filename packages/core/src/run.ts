import { MAX_MOXIE, MBDS, type Character, type CharacterId, type Mbd } from "./character.js";
import type { CharacterLog } from "./consequences.js";
import type { GameState } from "./state.js";
import type { Action, ContentEventBody } from "./types.js";

/**
 * A run is one mission (p14): Alert → Briefing → MBD assignment → Outfitting → Mission →
 * Debriefing. A new game is a one-shot run (D22). A campaign starts the next run in the
 * same game: characters carry over with per-run state reset and a fresh pack of clones
 * (p110), which the GM can change.
 */

export const RUN_PHASES = ["alert", "briefing", "mbd", "outfitting", "mission", "debriefing"] as const;
export type RunPhase = (typeof RUN_PHASES)[number];
export const RUN_PHASE_LABELS: Record<RunPhase, string> = {
  alert: "Mission Alert",
  briefing: "Briefing",
  mbd: "Mandatory Bonus Duties",
  outfitting: "Outfitting",
  mission: "Mission",
  debriefing: "Debriefing",
};
export const DEFAULT_CLONES_PER_MISSION = 6;

export interface RunState {
  /** 1 for the first mission in this game. */
  readonly number: number;
  readonly phase: RunPhase;
  /** Clones each Troubleshooter starts a mission with, the active one included (p110). */
  readonly clonesPerMission: number;
}

export const FIRST_RUN: RunState = { number: 1, phase: "alert", clonesPerMission: DEFAULT_CLONES_PER_MISSION };

type RunAction = Extract<Action, { type: "setRunPhase" | "setClonesPerMission" | "startNextRun" | "assignMbds" }>;

export interface RunStep {
  readonly state: GameState;
  readonly content: readonly ContentEventBody[];
  readonly log: readonly CharacterLog[];
}

/** Per-run state reset (D22): fresh clones, full Moxie, no wounds, flags or objectives. Gear stays. */
export function freshForRun(c: Character, clonesPerMission: number): Character {
  const { losingIt: _l, throttled: _t, missionObjective: _m, mbd: _b, ...rest } = c;
  void [_l, _t, _m, _b];
  const { secretObjective: _o, ...secret } = c.secret;
  void _o;
  return {
    ...rest,
    cloneNumber: 1,
    clonesRemaining: clonesPerMission - 1,
    moxie: MAX_MOXIE,
    wounds: { hurt: false, injured: false, maimed: false, dead: false },
    treasonStars: 0,
    secret,
  };
}

export function applyRunAction(state: GameState, action: RunAction): RunStep | string {
  if (action.by.kind !== "gm") return "only the GM runs the mission";
  const run = state.run;
  const all = { kind: "all" } as const;
  switch (action.type) {
    case "setRunPhase": {
      if (!RUN_PHASES.includes(action.phase)) return "unknown mission phase";
      const next = { ...run, phase: action.phase };
      return { state: { ...state, run: next }, content: [{ type: "runUpdated", by: action.by, audience: all, change: "phase", run: next }], log: [] };
    }
    case "setClonesPerMission": {
      if (!Number.isInteger(action.clones) || action.clones < 1 || action.clones > 20) return "clones per mission must be 1–20";
      const next = { ...run, clonesPerMission: action.clones };
      return { state: { ...state, run: next }, content: [{ type: "runUpdated", by: action.by, audience: { kind: "gm" }, change: "options", run: next }], log: [] };
    }
    case "startNextRun": {
      if (state.rolls.length > 0) return "finish or cancel the rolls in progress first";
      if (state.creation) return "finish or cancel character creation first";
      const next: RunState = { ...run, number: run.number + 1, phase: "alert" };
      const characters: Record<CharacterId, Character> = {};
      const log: CharacterLog[] = [];
      for (const c of Object.values(state.characters)) {
        characters[c.id] = freshForRun(c, run.clonesPerMission);
        log.push({ characterId: c.id, name: c.name, reason: `mission ${String(next.number)}: ${String(run.clonesPerMission)} fresh clones, Moxie 8, wounds and flags cleared` });
      }
      const { combat: _c, ...rest } = state;
      void _c;
      return {
        state: { ...rest, run: next, characters, accusations: [], powerUses: [], favours: [] },
        content: [{ type: "runUpdated", by: action.by, audience: all, change: "started", run: next }],
        log,
      };
    }
    case "assignMbds": {
      let characters = state.characters;
      const log: CharacterLog[] = [];
      for (const [id, mbd] of Object.entries(action.assignments)) {
        const c = characters[id];
        if (!c) return `no character ${id}`;
        if (mbd !== null && !(MBDS as readonly string[]).includes(mbd)) return `unknown duty ${mbd}`;
        const { mbd: _old, ...rest } = c;
        void _old;
        characters = { ...characters, [id]: mbd === null ? rest : { ...rest, mbd: mbd as Mbd } };
        log.push({ characterId: id, name: c.name, reason: mbd === null ? "duty cleared" : `duty: ${mbd}` });
      }
      return { state: { ...state, characters }, content: [{ type: "runUpdated", by: action.by, audience: all, change: "duties", run }], log };
    }
  }
}

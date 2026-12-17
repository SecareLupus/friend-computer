import type { Character, CharacterId } from "./character.js";
import type { CombatState } from "./combat.js";
import type { CreationState } from "./creation.js";
import type { Sector } from "./map.js";
import type { Mission, MissionPack } from "./mission.js";
import type { Npc } from "./npc.js";
import { FIRST_EVENTS, type EventsState } from "./event.js";
import { FIRST_ASSIST, type AssistState } from "./assist.js";
import type { DetailEntry } from "./details.js";
import type { OracleEntry } from "./oracle.js";
import type { DebriefState, RunSummary } from "./debrief.js";
import { FIRST_RUN, type RunState } from "./run.js";
import type { Accusation, FavourRequest, PowerUse } from "./consequences.js";
import type { RollSession } from "./roll.js";
import { seedRng, type RngState } from "./rng.js";
import type { ContentEventType, Draft, DraftId, EventId } from "./types.js";

export const SCHEMA_VERSION = 11;

/** All engine state. Plain data: JSON-serialisable, never mutated in place. */
export interface GameState {
  readonly schemaVersion: typeof SCHEMA_VERSION;
  readonly rng: RngState;
  /** Id of the next published event. Monotonic, in publication order. */
  readonly nextEventId: EventId;
  readonly gate: GateState;
  readonly characters: Readonly<Record<CharacterId, Character>>;
  readonly nextCharacterId: number;
  /** Roll sessions in progress (D17). Finished ones leave state; the log keeps them. */
  readonly rolls: readonly RollSession[];
  readonly nextRollId: number;
  /** The mission in progress (D22). */
  readonly run: RunState;
  /** Guided character creation in progress, if any (pp. 20–23). */
  readonly creation?: CreationState;
  /** The generated sector, if any (D22). Holds every secret: GM-only. */
  readonly sector?: Sector;
  /** The loaded mission pack and the mission being prepared or played (D10). GM-only. */
  readonly missionPack?: MissionPack;
  readonly mission?: Mission;
  /** NPCs the GM has made (pp. 48–51). GM-only. */
  readonly npcs: readonly Npc[];
  readonly nextNpcId: number;
  /** The debriefing in progress (pp. 13, 26). */
  readonly debrief?: DebriefState;
  /** Summaries of finished missions in this game. */
  readonly history: readonly RunSummary[];
  /** Random events (M2.5): the pack, the drawn proposal, stocked floors, the log. GM-only. */
  readonly events: EventsState;
  /** GM assist levels and the console's obligations (M3, D24). */
  readonly assist: AssistState;
  /** The GM's oracle questions, newest last (GM-only). */
  readonly oracle: readonly OracleEntry[];
  /** Alpha Complex details drawn by the GM, newest last (GM-only, M3.6). */
  readonly details: readonly DetailEntry[];
  /** VTT options (M3 Phase D): GMs who draw their own maps turn scene management off. */
  readonly vtt: { readonly manageScenes: boolean };
  /** The fight in progress, if any (p32). */
  readonly combat?: CombatState;
  /** Open accusations, waiting for the GM (pp. 45–46). */
  readonly accusations: readonly Accusation[];
  /** Mutant power uses waiting for the GM to close (pp. 42–43). */
  readonly powerUses: readonly PowerUse[];
  /** Favour requests in negotiation (pp. 31, 84, 93). */
  readonly favours: readonly FavourRequest[];
  /** Shared counter for accusations, power uses and favours. */
  readonly nextRequestId: number;
}

/** Approval gate (D7). */
export interface GateState {
  /** GM-side content waiting for sign-off, oldest first. */
  readonly drafts: readonly Draft[];
  readonly nextDraftId: DraftId;
  /** Standing sign-off: GM-issued events of these types publish without a draft. */
  readonly autoPublish: readonly ContentEventType[];
}

export function createGameState(seed: string): GameState {
  return {
    schemaVersion: SCHEMA_VERSION,
    rng: seedRng(seed),
    nextEventId: 1,
    gate: { drafts: [], nextDraftId: 1, autoPublish: [] },
    characters: {},
    nextCharacterId: 1,
    rolls: [],
    nextRollId: 1,
    ...PHASE_C_EMPTY,
    run: FIRST_RUN,
    npcs: [],
    nextNpcId: 1,
    history: [],
    events: FIRST_EVENTS,
    assist: FIRST_ASSIST,
    oracle: [],
    details: [],
    vtt: { manageScenes: true },
  };
}

const PHASE_C_EMPTY = { accusations: [], powerUses: [], favours: [], nextRequestId: 1 } as const;

/**
 * Bring saved state from any earlier schema version up to the current one.
 * Returns an error string for data this build cannot read.
 */
export function migrateState(raw: unknown): GameState | string {
  if (typeof raw !== "object" || raw === null) return "saved state is not an object";
  let s = raw as Record<string, unknown>;
  const version = s.schemaVersion;
  if (typeof version !== "number" || !Number.isInteger(version)) return "saved state has no schemaVersion";
  if (version > SCHEMA_VERSION) return `saved state is from a newer version (schema ${String(version)})`;
  if (version < 1) return `unknown schema version ${String(version)}`;
  // v1 (M0) → v2 (M1): characters and roll sessions.
  if (version === 1) s = { ...s, schemaVersion: 2, characters: {}, nextCharacterId: 1, rolls: [], nextRollId: 1 };
  // v2 → v3 (M1 Phase C): combat, accusations, power uses, favours; new roll fields.
  if (s.schemaVersion === 2) {
    const rolls = (s.rolls as Record<string, unknown>[]).map((r) => ({ effect: "none", armourAuto: false, bump: 0, ...r }));
    s = { ...s, schemaVersion: 3, rolls, ...PHASE_C_EMPTY };
  }
  // v3 → v4 (M2 Phase A): the run.
  if (s.schemaVersion === 3) s = { ...s, schemaVersion: 4, run: FIRST_RUN };
  // v4 → v5 (M2 Phase C): objectives become lists, public and secret.
  if (s.schemaVersion === 4) {
    const characters = Object.fromEntries(
      Object.entries((s.characters ?? {}) as Record<string, Record<string, unknown>>).map(([id, c]) => {
        const { missionObjective, ...rest } = c;
        const { secretObjective, ...secret } = (c.secret ?? {}) as Record<string, unknown>;
        return [
          id,
          {
            ...rest,
            ...(typeof missionObjective === "string" && missionObjective !== "" && { objectives: [missionObjective] }),
            secret: { ...secret, ...(typeof secretObjective === "string" && secretObjective !== "" && { objectives: [secretObjective] }) },
          },
        ];
      }),
    );
    s = { ...s, schemaVersion: 5, characters };
  }
  // v5 → v6 (M2 Phase D): NPCs, run history, meta-layer options.
  if (s.schemaVersion === 5) {
    const run = s.run as Record<string, unknown>;
    s = { ...s, schemaVersion: 6, npcs: [], nextNpcId: 1, history: [], run: { carryXp: false, upgrades: false, ...run } };
  }
  // v6 → v7 (M2.5): random events.
  if (s.schemaVersion === 6) s = { ...s, schemaVersion: 7, events: FIRST_EVENTS };
  // v7 → v8 (M3): GM assist; event stocking now follows the Pacing level.
  if (s.schemaVersion === 7) {
    const { autoStock: _a, ...events } = s.events as Record<string, unknown>;
    void _a;
    s = { ...s, schemaVersion: 8, events, assist: FIRST_ASSIST };
  }
  // v8 → v9 (M3 Phase B): queued trigger events, the oracle.
  if (s.schemaVersion === 8) s = { ...s, schemaVersion: 9, events: { queued: [], ...(s.events as Record<string, unknown>) }, oracle: [] };
  // v9 → v10 (M3 Phase D): VTT options.
  if (s.schemaVersion === 9) s = { ...s, schemaVersion: 10, vtt: { manageScenes: true } };
  // v10 → v11 (M3.6): Alpha Complex details.
  if (s.schemaVersion === 10) s = { ...s, schemaVersion: 11, details: [] };
  return s as unknown as GameState;
}

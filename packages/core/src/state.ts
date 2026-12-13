import { seedRng, type RngState } from "./rng.js";
import type { ContentEventType, Draft, DraftId, EventId } from "./types.js";

/** All engine state. Plain data: JSON-serialisable, never mutated in place. */
export interface GameState {
  readonly schemaVersion: 1;
  readonly rng: RngState;
  /** Id of the next published event. Monotonic, in publication order. */
  readonly nextEventId: EventId;
  readonly gate: GateState;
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
    schemaVersion: 1,
    rng: seedRng(seed),
    nextEventId: 1,
    gate: { drafts: [], nextDraftId: 1, autoPublish: [] },
  };
}

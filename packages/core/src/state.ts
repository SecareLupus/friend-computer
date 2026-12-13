import { seedRng, type RngState } from "./rng.js";

/** All engine state. Plain data: JSON-serialisable, never mutated in place. */
export interface GameState {
  readonly schemaVersion: 1;
  readonly rng: RngState;
  /** Id of the next emitted event. Monotonic. */
  readonly nextEventId: number;
}

export function createGameState(seed: string): GameState {
  return { schemaVersion: 1, rng: seedRng(seed), nextEventId: 1 };
}

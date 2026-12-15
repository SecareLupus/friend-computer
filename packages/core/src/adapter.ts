import type { GameState } from "./state.js";
import type { Action, GameEvent } from "./types.js";

/**
 * Adapter contract. See docs/adapter-contract.md for the full rules.
 *
 * D9: exactly one Host (the GM server, D21) owns state and runs the engine. Adapters are
 * input/output devices: they deliver events and submit actions. They run no rules.
 */

/** Persists the single canonical GameState. Implemented by the host platform. */
export interface StateStore {
  load(): Promise<GameState | undefined>;
  /** Persist the starting state of a new game, before any action is committed. */
  initialize?(state: GameState): Promise<void>;
  /**
   * Durably record an applied action and the state it produced. Must not resolve until
   * both are safe: the host delivers nothing that was not committed.
   */
  commit(action: Action, state: GameState): Promise<void>;
}

/** Result of submitting an action, as seen by the adapter that submitted it. */
export type SubmitResult =
  | { readonly ok: true; readonly events: readonly GameEvent[] }
  | { readonly ok: false; readonly error: string };

export type Unsubscribe = () => void;

/** An input/output device (Foundry, the GM app's own panels, a future VTT). */
export interface Adapter {
  /** Stable id for logs and error reports, e.g. "foundry". */
  readonly id: string;

  /**
   * Deliver published events. The adapter must show each event to exactly its
   * audience (see `Audience`), and may ignore event types it does not render.
   * Called in event-id order. Must not throw for an unknown event type.
   */
  deliver(events: readonly GameEvent[]): Promise<void>;

  /**
   * Register the host's submit function. The adapter calls it for every action its
   * users take. The adapter MUST set `action.by` from the platform's authenticated
   * identity (e.g. the Foundry user who sent the message), never from client data.
   */
  connect(submit: (action: Action) => Promise<SubmitResult>): Unsubscribe;
}

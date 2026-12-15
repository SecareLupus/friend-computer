import type { Adapter, StateStore, SubmitResult, Unsubscribe } from "./adapter.js";
import { apply } from "./engine.js";
import { createGameState, type GameState } from "./state.js";
import type { Action, GameEvent } from "./types.js";

export interface DeliveryFailure {
  readonly adapterId: string;
  readonly error: unknown;
}

export interface HostOptions {
  readonly store: StateStore;
  readonly adapters: readonly Adapter[];
  /** Seed for a new game when the store is empty. */
  readonly seed: string;
  /** Called when an adapter's `deliver` rejects. Other adapters still receive events. */
  readonly onDeliveryFailure?: (failure: DeliveryFailure) => void;
  /** Called after each committed action, before delivery, with the new state. */
  readonly onCommitted?: (state: GameState, events: readonly GameEvent[]) => void;
}

export interface Host {
  /** Current canonical state. */
  readonly state: GameState;
  /** Submit an action directly (the host's own UI uses this). */
  submit(action: Action): Promise<SubmitResult>;
  /** Disconnect all adapters. */
  close(): void;
}

/**
 * Reference host (D9). Guarantees:
 * - Actions are applied one at a time, in submission order.
 * - State is saved before any event is delivered, so nothing reaches players that
 *   was not persisted. If saving fails, the action is rejected and state is unchanged.
 * - Every adapter receives every published event; each filters by audience.
 */
export async function startHost(options: HostOptions): Promise<Host> {
  const loaded = await options.store.load();
  let state: GameState = loaded ?? createGameState(options.seed);
  if (loaded === undefined) await options.store.initialize?.(state);
  let queue: Promise<unknown> = Promise.resolve();

  async function run(action: Action): Promise<SubmitResult> {
    const result = apply(state, action);
    if (!result.ok) return result;
    try {
      await options.store.commit(action, result.state);
    } catch (error) {
      return { ok: false, error: `failed to save state: ${String(error)}` };
    }
    state = result.state;
    options.onCommitted?.(state, result.events);
    await deliver(result.events);
    return { ok: true, events: result.events };
  }

  async function deliver(events: readonly GameEvent[]): Promise<void> {
    if (events.length === 0) return;
    await Promise.all(
      options.adapters.map(async (adapter) => {
        try {
          await adapter.deliver(events);
        } catch (error) {
          options.onDeliveryFailure?.({ adapterId: adapter.id, error });
        }
      }),
    );
  }

  function submit(action: Action): Promise<SubmitResult> {
    const next = queue.then(() => run(action));
    queue = next.catch(() => undefined);
    return next;
  }

  const unsubscribes: Unsubscribe[] = options.adapters.map((a) => a.connect(submit));

  return {
    get state() {
      return state;
    },
    submit,
    close() {
      for (const u of unsubscribes) u();
    },
  };
}

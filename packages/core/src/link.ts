import type { SubmitResult } from "./adapter.js";
import type { GameState } from "./state.js";
import type { Action, GameEvent } from "./types.js";

/**
 * Protocol between the GM server (D21) and its browser consoles, carried as JSON over a
 * WebSocket. The server is the authority; consoles render state and submit actions.
 * Transport-neutral: no DOM or Node APIs here.
 *
 * Console → server: `submit`. Server → console: `result` (one per submit) and `update`
 * (after every committed action, and once on connect with no events).
 */
export type ConsoleMessage = { readonly type: "submit"; readonly id: string; readonly action: Action };

export type ServerMessage =
  | { readonly type: "result"; readonly id: string; readonly result: SubmitResult }
  | {
      readonly type: "update";
      /** Full state. Consoles are GM-only, so nothing is redacted here. */
      readonly state: GameState;
      readonly events: readonly GameEvent[];
      /** Folder the game is saved in, for display. */
      readonly gameDir: string;
    };

export function parseConsoleMessage(data: unknown): ConsoleMessage | undefined {
  if (typeof data !== "object" || data === null) return undefined;
  const m = data as Record<string, unknown>;
  if (m.type !== "submit" || typeof m.id !== "string" || m.id.length > 100) return undefined;
  if (typeof m.action !== "object" || m.action === null || typeof (m.action as { type?: unknown }).type !== "string") {
    return undefined;
  }
  return m as unknown as ConsoleMessage;
}

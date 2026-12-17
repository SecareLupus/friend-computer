import type { SubmitResult } from "./adapter.js";
import { isConsoleCommand, type ConsoleCommand, type GmView } from "./gm-view.js";
import type { Mirror } from "./project.js";
import type { Action, GameEvent } from "./types.js";

/**
 * Message protocol between a VTT's GM client and the GM app (the host), carried over
 * any message channel (e.g. window.postMessage). Transport-neutral: no DOM here.
 *
 * Handshake: the host announces `welcome` when it loads; the VTT answers `hello`
 * and `users`. Then VTT → host: `submit` (and `users` on change); host → VTT:
 * `result` (one per submit) and `deliver`.
 */
export const BRIDGE_TAG = "friend-computer";
export const BRIDGE_VERSION = 2;

/** A platform user, as the VTT reports it. `id` is used as the engine PlayerId. */
export interface BridgeUser {
  readonly id: string;
  readonly name: string;
  readonly isGM: boolean;
  readonly active: boolean;
}

export type BridgeMessage =
  | { readonly type: "hello"; readonly platform: string }
  | { readonly type: "welcome" }
  | { readonly type: "users"; readonly users: readonly BridgeUser[] }
  | { readonly type: "submit"; readonly id: string; readonly action: Action }
  | { readonly type: "result"; readonly id: string; readonly result: SubmitResult }
  | { readonly type: "deliver"; readonly events: readonly GameEvent[] }
  /** Host → VTT: projections to mirror (D9). Sent on connect and after every change. */
  | { readonly type: "mirror"; readonly mirror: Mirror }
  /** Host → the VTT's GM client only: the whole state and the feed, for running play there (M3.5). */
  | { readonly type: "gmView"; readonly view: GmView }
  /** VTT → host: something only the console can do (an idea's tables, Quick start, snoozes). */
  | { readonly type: "command"; readonly command: ConsoleCommand };

export type BridgeEnvelope = BridgeMessage & { readonly tag: typeof BRIDGE_TAG; readonly v: typeof BRIDGE_VERSION };

export function envelope(message: BridgeMessage): BridgeEnvelope {
  return { ...message, tag: BRIDGE_TAG, v: BRIDGE_VERSION };
}

const TYPES: ReadonlySet<string> = new Set(["hello", "welcome", "users", "submit", "result", "deliver", "mirror", "gmView", "command"]);

/**
 * Accept only well-formed envelopes of this protocol and version. Checks the shape the
 * receiver relies on; the engine still validates every action itself.
 */
export function parseBridgeMessage(data: unknown): BridgeMessage | undefined {
  if (typeof data !== "object" || data === null) return undefined;
  const m = data as Record<string, unknown>;
  if (m.tag !== BRIDGE_TAG || m.v !== BRIDGE_VERSION || typeof m.type !== "string" || !TYPES.has(m.type)) {
    return undefined;
  }
  switch (m.type) {
    case "hello":
      return typeof m.platform === "string" ? (m as unknown as BridgeMessage) : undefined;
    case "welcome":
      return m as unknown as BridgeMessage;
    case "users":
      return Array.isArray(m.users) && m.users.every(isBridgeUser) ? (m as unknown as BridgeMessage) : undefined;
    case "submit":
      return typeof m.id === "string" && isObject(m.action) && typeof m.action.type === "string"
        ? (m as unknown as BridgeMessage)
        : undefined;
    case "result":
      return typeof m.id === "string" && isObject(m.result) && typeof m.result.ok === "boolean"
        ? (m as unknown as BridgeMessage)
        : undefined;
    case "deliver":
      return Array.isArray(m.events) ? (m as unknown as BridgeMessage) : undefined;
    case "mirror":
      return isObject(m.mirror) && Array.isArray(m.mirror.characters) && Array.isArray(m.mirror.views)
        ? (m as unknown as BridgeMessage)
        : undefined;
    case "gmView":
      return isObject(m.view) && isObject(m.view.state) && isObject(m.view.feed) && Array.isArray(m.view.feed.ideas) ? (m as unknown as BridgeMessage) : undefined;
    case "command":
      return isConsoleCommand(m.command) ? (m as unknown as BridgeMessage) : undefined;
    default:
      return undefined;
  }
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null;
}

function isBridgeUser(v: unknown): v is BridgeUser {
  return (
    isObject(v) &&
    typeof v.id === "string" &&
    typeof v.name === "string" &&
    typeof v.isGM === "boolean" &&
    typeof v.active === "boolean"
  );
}

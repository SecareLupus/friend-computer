// @friend-computer/core — platform-agnostic rules engine.
// Must not depend on the DOM, network, storage or any VTT. See docs/DECISIONS.md (D3).
export { apply, MAX_NOTE_LENGTH, type ApplyResult } from "./engine.js";
export type { Adapter, StateStore, SubmitResult, Unsubscribe } from "./adapter.js";
export {
  BRIDGE_TAG,
  BRIDGE_VERSION,
  envelope,
  parseBridgeMessage,
  type BridgeEnvelope,
  type BridgeMessage,
  type BridgeUser,
} from "./bridge.js";
export * from "./character.js";
export { parseConsoleMessage, type ConsoleMessage, type ServerMessage } from "./link.js";
export { startHost, type DeliveryFailure, type Host, type HostOptions } from "./host.js";
export { reachesPlayers, resolveAudience } from "./audience.js";
export { MAX_NODE, MAX_TREASON_STARS, rollNodeDice, scoreNodeRoll } from "./node.js";
export * from "./project.js";
export * from "./roll.js";
export * from "./combat.js";
export * from "./creation.js";
export * from "./random.js";
export * from "./run.js";
export * from "./map.js";
export * from "./floor.js";
export * from "./sector-actions.js";
export * from "./grammar.js";
export * from "./mission.js";
export * from "./npc.js";
export * from "./event.js";
export * from "./assist.js";
export * from "./oracle.js";
export * from "./details.js";
export * from "./map-style.js";
export * from "./beats.js";
export * from "./sector-edit.js";
export * from "./gm-view.js";
export * from "./difficulty.js";
export * from "./debrief.js";
export * from "./consequences.js";
export * from "./wounds.js";
export { createGameState, migrateState, SCHEMA_VERSION, type GameState, type GateState } from "./state.js";
export { nextInt, nextUint32, RngCursor, seedRng, type RngState } from "./rng.js";
export type * from "./types.js";

// @friend-computer/core — platform-agnostic rules engine.
// Must not depend on the DOM, network, storage or any VTT. See docs/DECISIONS.md (D3).
export { apply, type ApplyResult } from "./engine.js";
export type { Adapter, StateStore, SubmitResult, Unsubscribe } from "./adapter.js";
export { startHost, type DeliveryFailure, type Host, type HostOptions } from "./host.js";
export { reachesPlayers, resolveAudience } from "./audience.js";
export { MAX_NODE, MAX_TREASON_STARS, rollNodeDice, scoreNodeRoll } from "./node.js";
export { createGameState, type GameState, type GateState } from "./state.js";
export { nextInt, nextUint32, RngCursor, seedRng, type RngState } from "./rng.js";
export type * from "./types.js";

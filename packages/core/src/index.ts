// @friend-computer/core — platform-agnostic rules engine.
// Must not depend on the DOM, network, storage or any VTT. See docs/DECISIONS.md (D3).
export { apply, MAX_NODE, MAX_TREASON_STARS, scoreNodeRoll, type ApplyResult } from "./engine.js";
export { createGameState, type GameState } from "./state.js";
export { nextInt, nextUint32, RngCursor, seedRng, type RngState } from "./rng.js";
export type * from "./types.js";

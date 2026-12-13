/**
 * Seeded, serialisable RNG (sfc32). Pure: every call takes a state and returns the
 * next state, so the RNG can live inside GameState and replays are deterministic.
 */

/** Four unsigned 32-bit words. Plain data: JSON-serialisable. */
export type RngState = readonly [number, number, number, number];

/** Hash a string into four 32-bit words (cyrb128). Used only for seeding. */
function cyrb128(input: string): RngState {
  let h1 = 1779033703, h2 = 3144134277, h3 = 1013904242, h4 = 2773480762;
  for (let i = 0; i < input.length; i++) {
    const k = input.charCodeAt(i);
    h1 = h2 ^ Math.imul(h1 ^ k, 597399067);
    h2 = h3 ^ Math.imul(h2 ^ k, 2869860233);
    h3 = h4 ^ Math.imul(h3 ^ k, 951274213);
    h4 = h1 ^ Math.imul(h4 ^ k, 2716044179);
  }
  h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067);
  h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233);
  h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213);
  h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179);
  h1 ^= h2 ^ h3 ^ h4; h2 ^= h1; h3 ^= h1; h4 ^= h1;
  return [h1 >>> 0, h2 >>> 0, h3 >>> 0, h4 >>> 0];
}

/** One sfc32 step: returns a uint32 and the next state. */
export function nextUint32(state: RngState): [number, RngState] {
  let [a, b, c, d] = state;
  const t = (((a + b) | 0) + d) | 0;
  d = (d + 1) | 0;
  a = b ^ (b >>> 9);
  b = (c + (c << 3)) | 0;
  c = (c << 21) | (c >>> 11);
  c = (c + t) | 0;
  return [t >>> 0, [a >>> 0, b >>> 0, c >>> 0, d >>> 0]];
}

/** Create a state from a seed string, discarding the first outputs to mix it. */
export function seedRng(seed: string): RngState {
  let state = cyrb128(seed);
  for (let i = 0; i < 15; i++) state = nextUint32(state)[1];
  return state;
}

/**
 * Integer in [min, max], uniformly distributed (rejection sampling, no modulo bias).
 */
export function nextInt(state: RngState, min: number, max: number): [number, RngState] {
  if (!Number.isInteger(min) || !Number.isInteger(max) || max < min) {
    throw new RangeError(`nextInt: invalid range [${String(min)}, ${String(max)}]`);
  }
  const range = max - min + 1;
  if (range > 0x1_0000_0000) throw new RangeError("nextInt: range exceeds 2^32");
  const limit = 0x1_0000_0000 - (0x1_0000_0000 % range);
  let s = state;
  for (;;) {
    const [value, next] = nextUint32(s);
    s = next;
    if (value < limit) return [min + (value % range), s];
  }
}

/**
 * Mutable convenience wrapper for use *inside* a single pure function. Start from a
 * state, draw values, then read `.state` back out. Never share one across calls.
 */
export class RngCursor {
  #state: RngState;
  constructor(state: RngState) { this.#state = state; }
  get state(): RngState { return this.#state; }
  int(min: number, max: number): number {
    const [v, s] = nextInt(this.#state, min, max);
    this.#state = s;
    return v;
  }
  die(sides: number): number { return this.int(1, sides); }
}

import { describe, expect, it } from "vitest";
import { nextInt, nextUint32, RngCursor, seedRng } from "./rng.js";

describe("rng", () => {
  it("same seed gives the same sequence", () => {
    const a = new RngCursor(seedRng("alpha"));
    const b = new RngCursor(seedRng("alpha"));
    const seqA = Array.from({ length: 50 }, () => a.die(6));
    const seqB = Array.from({ length: 50 }, () => b.die(6));
    expect(seqA).toEqual(seqB);
  });

  it("different seeds diverge", () => {
    expect(seedRng("alpha")).not.toEqual(seedRng("beta"));
    expect(nextUint32(seedRng("alpha"))[0]).not.toBe(nextUint32(seedRng("beta"))[0]);
  });

  it("is pure: drawing does not mutate the input state", () => {
    const s = seedRng("pure");
    const copy = [...s];
    nextInt(s, 1, 6);
    expect([...s]).toEqual(copy);
  });

  it("state survives a JSON round trip", () => {
    const c = new RngCursor(seedRng("json"));
    c.die(6);
    const restored = new RngCursor(JSON.parse(JSON.stringify(c.state)) as typeof c.state);
    expect(restored.die(20)).toBe(c.die(20));
  });

  it("stays in range and is roughly uniform", () => {
    const c = new RngCursor(seedRng("uniform"));
    const counts = [0, 0, 0, 0, 0, 0];
    const n = 60_000;
    for (let i = 0; i < n; i++) {
      const v = c.die(6);
      expect(v).toBeGreaterThanOrEqual(1);
      expect(v).toBeLessThanOrEqual(6);
      counts[v - 1]! += 1;
    }
    for (const count of counts) expect(Math.abs(count - n / 6)).toBeLessThan(n / 6 * 0.05);
  });

  it("rejects invalid ranges", () => {
    expect(() => nextInt(seedRng("x"), 6, 1)).toThrow(RangeError);
    expect(() => nextInt(seedRng("x"), 1.5, 3)).toThrow(RangeError);
  });
});

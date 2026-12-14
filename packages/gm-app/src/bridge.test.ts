import { describe, expect, it } from "vitest";
import { isVttOriginAllowed } from "./bridge.js";

function memoryStorage(): Storage {
  const m = new Map<string, string>();
  return {
    get length() {
      return m.size;
    },
    clear: () => m.clear(),
    getItem: (k) => m.get(k) ?? null,
    key: (i) => [...m.keys()][i] ?? null,
    removeItem: (k) => void m.delete(k),
    setItem: (k, v) => void m.set(k, v),
  };
}

describe("isVttOriginAllowed", () => {
  it("asks once for a new origin and remembers a yes", () => {
    const storage = memoryStorage();
    let asked = 0;
    const yes = () => (asked++, true);
    expect(isVttOriginAllowed("http://192.168.1.5:30000", storage, yes)).toBe(true);
    expect(isVttOriginAllowed("http://192.168.1.5:30000", storage, yes)).toBe(true);
    expect(asked).toBe(1);
  });

  it("does not remember a no", () => {
    const storage = memoryStorage();
    expect(isVttOriginAllowed("http://localhost:30000", storage, () => false)).toBe(false);
    expect(isVttOriginAllowed("http://localhost:30000", storage, () => true)).toBe(true);
  });

  it("rejects anything that is not a bare origin, without asking", () => {
    const never = () => {
      throw new Error("should not ask");
    };
    for (const bad of ["not a url", "http://localhost:30000/path", "javascript:alert(1)", ""]) {
      expect(isVttOriginAllowed(bad, memoryStorage(), never)).toBe(false);
    }
  });
});

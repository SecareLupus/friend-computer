import { createGameState } from "@friend-computer/core";
import { describe, expect, it } from "vitest";
import { webStorageStore } from "./store.js";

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

describe("webStorageStore", () => {
  it("returns undefined when empty, then round-trips state", async () => {
    const store = webStorageStore(memoryStorage(), "k");
    expect(await store.load()).toBeUndefined();
    const s = createGameState("x");
    await store.save(s);
    expect(await store.load()).toEqual(s);
    store.clear();
    expect(await store.load()).toBeUndefined();
  });
});

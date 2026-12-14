import type { GameState, StateStore } from "@friend-computer/core";

/**
 * StateStore backed by Web Storage. Temporary home for the canonical state until the
 * GM app link spike (M0 task 5) decides whether the host runs in the browser or in a
 * local server.
 */
export function webStorageStore(storage: Storage, key: string): StateStore & { clear(): void } {
  return {
    load() {
      const raw = storage.getItem(key);
      return Promise.resolve(raw === null ? undefined : (JSON.parse(raw) as GameState));
    },
    save(state) {
      storage.setItem(key, JSON.stringify(state));
      return Promise.resolve();
    },
    clear() {
      storage.removeItem(key);
    },
  };
}

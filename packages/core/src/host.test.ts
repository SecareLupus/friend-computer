import { describe, expect, it } from "vitest";
import type { Adapter, StateStore, SubmitResult } from "./adapter.js";
import { startHost } from "./host.js";
import type { GameState } from "./state.js";
import type { Action, GameEvent } from "./types.js";

const gm = { kind: "gm" } as const;
const alice = { kind: "player", playerId: "alice" } as const;
const roll = (by: Action["by"]): Action => ({ type: "rollNode", by, node: 2, audience: { kind: "all" } });

function memoryStore(initial?: GameState): StateStore & { saved: GameState[]; failNext: boolean } {
  const store = {
    saved: [] as GameState[],
    failNext: false,
    load: () => Promise.resolve(initial),
    commit: (_a: Action, s: GameState) => {
      if (store.failNext) {
        store.failNext = false;
        return Promise.reject(new Error("disk full"));
      }
      store.saved.push(s);
      return Promise.resolve();
    },
  };
  return store;
}

function fakeAdapter(id: string, opts: { failDeliver?: boolean } = {}) {
  let submit: ((a: Action) => Promise<SubmitResult>) | undefined;
  const delivered: GameEvent[] = [];
  const adapter: Adapter = {
    id,
    deliver: (events) => {
      if (opts.failDeliver) return Promise.reject(new Error("offline"));
      delivered.push(...events);
      return Promise.resolve();
    },
    connect: (s) => {
      submit = s;
      return () => {
        submit = undefined;
      };
    },
  };
  return { adapter, delivered, send: (a: Action) => submit?.(a), connected: () => submit !== undefined };
}

describe("reference host", () => {
  it("routes adapter input through the engine and delivers to every adapter", async () => {
    const foundry = fakeAdapter("foundry");
    const panel = fakeAdapter("panel");
    const host = await startHost({ store: memoryStore(), adapters: [foundry.adapter, panel.adapter], seed: "h" });
    const r = await foundry.send(roll(alice));
    expect(r?.ok).toBe(true);
    expect(foundry.delivered.map((e) => e.type)).toEqual(["nodeRolled"]);
    expect(panel.delivered).toEqual(foundry.delivered);
    expect(host.state.nextEventId).toBe(2);
  });

  it("saves before delivering", async () => {
    const store = memoryStore();
    const order: string[] = [];
    const commit = store.commit;
    store.commit = (a, s) => {
      order.push("save");
      return commit(a, s);
    };
    const a = fakeAdapter("a");
    const deliver = a.adapter.deliver;
    const adapter: Adapter = { ...a.adapter, deliver: (e) => (order.push("deliver"), deliver(e)) };
    const host = await startHost({ store, adapters: [adapter], seed: "h" });
    await host.submit(roll(alice));
    expect(order).toEqual(["save", "deliver"]);
  });

  it("rejects the action and keeps state if saving fails", async () => {
    const store = memoryStore();
    const a = fakeAdapter("a");
    const host = await startHost({ store, adapters: [a.adapter], seed: "h" });
    const before = host.state;
    store.failNext = true;
    const r = await host.submit(roll(alice));
    expect(r.ok).toBe(false);
    expect(host.state).toBe(before);
    expect(a.delivered).toHaveLength(0);
  });

  it("returns engine errors without saving or delivering", async () => {
    const store = memoryStore();
    const a = fakeAdapter("a");
    const host = await startHost({ store, adapters: [a.adapter], seed: "h" });
    const r = await host.submit({ type: "approveDraft", by: alice, draftId: 1 });
    expect(r.ok).toBe(false);
    expect(store.saved).toHaveLength(0);
    expect(a.delivered).toHaveLength(0);
  });

  it("applies concurrent submissions one at a time, in order", async () => {
    const a = fakeAdapter("a");
    const host = await startHost({ store: memoryStore(), adapters: [a.adapter], seed: "h" });
    await Promise.all([host.submit(roll(alice)), host.submit(roll(alice)), host.submit(roll(alice))]);
    expect(a.delivered.map((e) => e.id)).toEqual([1, 2, 3]);
  });

  it("isolates a failing adapter from the others", async () => {
    const bad = fakeAdapter("bad", { failDeliver: true });
    const good = fakeAdapter("good");
    const failures: string[] = [];
    const host = await startHost({
      store: memoryStore(),
      adapters: [bad.adapter, good.adapter],
      seed: "h",
      onDeliveryFailure: (f) => failures.push(f.adapterId),
    });
    const r = await host.submit(roll(alice));
    expect(r.ok).toBe(true);
    expect(good.delivered).toHaveLength(1);
    expect(failures).toEqual(["bad"]);
  });

  it("resumes from stored state", async () => {
    const first = memoryStore();
    const h1 = await startHost({ store: first, adapters: [], seed: "h" });
    await h1.submit(roll(gm));
    const h2 = await startHost({ store: memoryStore(first.saved.at(-1)), adapters: [], seed: "ignored" });
    expect(h2.state).toEqual(h1.state);
    expect(h2.state.gate.drafts).toHaveLength(1);
  });

  it("disconnects adapters on close", async () => {
    const a = fakeAdapter("a");
    const host = await startHost({ store: memoryStore(), adapters: [a.adapter], seed: "h" });
    expect(a.connected()).toBe(true);
    host.close();
    expect(a.connected()).toBe(false);
  });
});

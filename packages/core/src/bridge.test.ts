import { describe, expect, it } from "vitest";
import { envelope, parseBridgeMessage } from "./index.js";

describe("bridge protocol", () => {
  it("round-trips valid messages through an envelope", () => {
    const msgs = [
      { type: "hello", platform: "foundry" },
      { type: "welcome" },
      { type: "users", users: [{ id: "u1", name: "Alice", isGM: false, active: true }] },
      { type: "submit", id: "q1", action: { type: "sendNote", by: { kind: "gm" }, to: ["u1"], text: "hi" } },
      { type: "result", id: "q1", result: { ok: false, error: "nope" } },
      { type: "deliver", events: [] },
    ] as const;
    for (const m of msgs) expect(parseBridgeMessage(JSON.parse(JSON.stringify(envelope(m))))).toMatchObject(m);
  });

  it("rejects foreign, wrong-version and malformed messages", () => {
    expect(parseBridgeMessage(null)).toBeUndefined();
    expect(parseBridgeMessage("hello")).toBeUndefined();
    expect(parseBridgeMessage({ type: "welcome" })).toBeUndefined();
    expect(parseBridgeMessage({ ...envelope({ type: "welcome" }), v: 1 })).toBeUndefined();
    // M3.5: GM views need a state and a feed; commands only the known console ones.
    expect(parseBridgeMessage({ ...envelope({ type: "welcome" }), type: "gmView", view: { state: {} } })).toBeUndefined();
    expect(parseBridgeMessage({ ...envelope({ type: "welcome" }), type: "command", command: { name: "rm", id: "x" } })).toBeUndefined();
    expect(parseBridgeMessage(envelope({ type: "command", command: { name: "idea", id: "quickStart" } }))).toMatchObject({ type: "command" });
    expect(parseBridgeMessage({ ...envelope({ type: "welcome" }), type: "nuke" })).toBeUndefined();
    expect(parseBridgeMessage({ ...envelope({ type: "welcome" }), type: "submit", id: "x" })).toBeUndefined();
    expect(parseBridgeMessage({ ...envelope({ type: "welcome" }), type: "users", users: [{ id: 1 }] })).toBeUndefined();
  });
});

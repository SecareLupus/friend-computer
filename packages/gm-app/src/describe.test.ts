import { describe, expect, it } from "vitest";
import { describeAudience, describeEvent, describeIssuer, setUserNames } from "./describe.js";

describe("user names", () => {
  it("shows names reported by the VTT and falls back to ids", () => {
    setUserNames([{ id: "u1", name: "Player2", isGM: false, active: true }]);
    expect(describeIssuer({ kind: "player", playerId: "u1" })).toBe("Player2");
    expect(describeIssuer({ kind: "player", playerId: "u9" })).toBe("u9");
    expect(describeAudience({ kind: "players", playerIds: ["u1", "u9"] })).toBe("players: Player2, u9");
    expect(
      describeEvent({
        id: 1, type: "noteSent", by: { kind: "player", playerId: "u1" }, to: ["u1"], text: "hi",
        audience: { kind: "players", playerIds: ["u1"] },
      }),
    ).toBe("[OOC] Note to Player2: hi");
  });
});

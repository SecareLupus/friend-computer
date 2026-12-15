import { describe, expect, it } from "vitest";
import { apply, createGameState } from "@friend-computer/core";
import { creationTables, randomSector } from "./creation-view.js";

describe("creation tables from the content package", () => {
  it("are accepted by the engine and carry the p21 starting gear", () => {
    const tables = creationTables();
    expect(tables.serviceGroups).toHaveLength(8);
    expect(tables.societies).toHaveLength(12);
    expect(tables.powers).toHaveLength(16);
    expect(tables.startingGear.map((g) => g.catalogueId)).toEqual(["redLaserPistol", "redReflecArmour"]);
    const r = apply(createGameState("t"), { type: "startCreation", by: { kind: "gm" }, mode: "draft", tables, seats: [{ playerId: "p", sector: randomSector() }] });
    expect(r.ok).toBe(true);
  });

  it("makes three-letter sectors", () => {
    expect(randomSector(() => 0)).toBe("AAA");
    expect(randomSector(() => 0.999)).toBe("ZZZ");
  });
});

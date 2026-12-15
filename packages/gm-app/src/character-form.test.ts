import { describe, expect, it } from "vitest";
import { gearToLines, parseGearLines, parseList } from "./character-form.js";
import { armourOf } from "./rolls-view.js";

describe("gear lines", () => {
  it("parses name | level | kind, with defaults, and round-trips", () => {
    const items = parseGearLines("Red laser pistol | 1 | weapon\n\nRed reflec | 1 | armour\nTowel", "g");
    expect(items).toEqual([
      { id: "g1", name: "Red laser pistol", level: 1, kind: "weapon" },
      { id: "g2", name: "Red reflec", level: 1, kind: "armour" },
      { id: "g3", name: "Towel", level: 0, kind: "other" },
    ]);
    if (typeof items === "string") throw new Error(items);
    expect(parseGearLines(gearToLines(items), "g")).toEqual(items);
  });

  it("round-trips attack types, clearance and catalogue refs", () => {
    const text = "Laser | 1 | weapon:laser | red | #laserPistol\nReflec | 2 | armour:laser,projectile\nBomb | 3 | other | treason";
    const items = parseGearLines(text, "g");
    if (typeof items === "string") throw new Error(items);
    expect(items[0]).toEqual({ id: "g1", name: "Laser", level: 1, kind: "weapon", damageType: "laser", clearance: "red", catalogueId: "laserPistol" });
    expect(items[1]).toMatchObject({ kind: "armour", protects: ["laser", "projectile"] });
    expect(items[2]).toMatchObject({ clearance: "treason" });
    expect(gearToLines(items)).toBe(text);
    expect(parseGearLines("Spoon | 1 | other:laser", "g")).toContain("attack types");
    expect(parseGearLines("Gun | 1 | weapon | plaid", "g")).toContain("clearance");
  });

  it.each([
    ["| 1 | weapon", "needs a name"],
    ["Laser | 21 | weapon", "level"],
    ["Laser | x", "level"],
    ["Laser | 1 | spoon", "kind"],
  ])("rejects %s", (line, message) => {
    expect(parseGearLines(line, "g")).toContain(message);
  });

  it("splits lists and drops blanks", () => {
    expect(parseList(" a \n\n b\n")).toEqual(["a", "b"]);
  });

  it("prefills armour from the target's best armour", () => {
    const gear = [
      { id: "a", name: "Reflec", level: 1, kind: "armour" as const },
      { id: "b", name: "Riot shield", level: 2, kind: "armour" as const },
      { id: "c", name: "Gun", level: 3, kind: "weapon" as const },
    ];
    expect(armourOf({ gear } as never)).toBe(2);
    expect(armourOf(undefined)).toBe(0);
  });
});

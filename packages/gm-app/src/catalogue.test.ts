import { describe, expect, it } from "vitest";
import { catalogueItem, ITEMS } from "@friend-computer/content";
import { armourAgainst, blankCharacter, type GearItem } from "@friend-computer/core";
import { catalogueLine, illegalItems, itemEffects } from "./catalogue.js";
import { gearToLines, parseGearLines } from "./character-form.js";

function gear(...ids: string[]): GearItem[] {
  const items = parseGearLines(
    ids.map((id) => {
      const item = catalogueItem(id);
      if (!item) throw new Error(`no catalogue item ${id}`);
      return catalogueLine(item);
    }).join("\n"),
    "g",
  );
  if (typeof items === "string") throw new Error(items);
  return items;
}

describe("catalogue in the console", () => {
  it("every catalogue item survives the gear text round trip", () => {
    const all = gear(...ITEMS.map((i) => i.id));
    expect(all).toHaveLength(ITEMS.length);
    expect(parseGearLines(gearToLines(all), "g")).toEqual(all);
    for (const [i, g] of all.entries()) expect(g).toMatchObject({ catalogueId: ITEMS[i]?.id, level: ITEMS[i]?.level, kind: ITEMS[i]?.kind });
  });

  it("drives armour by attack type (p38): reflec stops its own colour or lower only", () => {
    const [redLaser] = gear("redLaserPistol");
    const [orangeLaser] = gear("orangeLaserPistol");
    const redReflec = gear("redReflecArmour");
    expect(armourAgainst(redReflec, [redLaser!])).toBe(1);
    expect(armourAgainst(redReflec, [orangeLaser!])).toBe(0);
  });

  it("lists declared items' effects and flags illegal gear", () => {
    expect(itemEffects(gear("medkit"))[0]).toMatchObject({ name: "Medkit" });
    const [pistol] = itemEffects(gear("redLaserPistol")); // p41: Treason effect only
    expect(pistol?.success).toBeUndefined();
    expect(pistol?.treason).toBeDefined();
    const c = { ...blankCharacter("Ann"), id: "c1", secret: { treasonousGear: gear("medkit"), evidence: [], favours: [] } };
    expect(illegalItems(c).map((g) => g.name)).toEqual(["Medkit"]); // Orange item on a Red clone
    expect(illegalItems({ ...c, clearance: "orange" })).toEqual([]);
  });
});

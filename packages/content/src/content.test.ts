import { describe, expect, it } from "vitest";
import { BUTTON_IDEAS, FIRST_NAMES, ITEMS, MUTANT_POWERS, SECRET_SOCIETIES, SERVICE_GROUPS, catalogueItem, validateContent } from "./index.js";

const byId = <T extends { id: string }>(rows: readonly T[], id: string): T => rows.find((r) => r.id === id)!;

describe("content validation", () => {
  it("bundled content has no problems", () => {
    expect(validateContent()).toEqual([]);
  });

  it("matches the book's counts", () => {
    expect(SERVICE_GROUPS).toHaveLength(8);
    expect(SECRET_SOCIETIES).toHaveLength(12);
    expect(MUTANT_POWERS).toHaveLength(16);
  });

  it("reports duplicates, bad Skills and wrong counts", () => {
    const first = SERVICE_GROUPS[0]!;
    const problems = validateContent({
      serviceGroups: [first, { ...first, minusSkills: ["science", "notASkill" as "science"] }],
      secretSocieties: SECRET_SOCIETIES,
      mutantPowers: MUTANT_POWERS,
      items: ITEMS,
    });
    expect(problems).toContain("serviceGroups: duplicate id armedForces");
    expect(problems).toContain("serviceGroups.armedForces: unknown Skill notASkill");
    expect(problems).toContain("serviceGroups: expected 8 records, found 2");
  });
});

describe("service groups (p22 table)", () => {
  it("spot-checks rows", () => {
    // p22. Table wins over the p21 example, which pairs Science with Charm instead.
    expect(byId(SERVICE_GROUPS, "armedForces")).toMatchObject({ stat: "violence", minusSkills: ["science", "stealth"] });
    // p22
    expect(byId(SERVICE_GROUPS, "cpu")).toMatchObject({ stat: "brains", minusSkills: ["guns", "operate"] });
    // Erratum ruling: the book prints R&D -1 Operate; we use Bureaucracy (see service-groups.ts).
    expect(byId(SERVICE_GROUPS, "rnd")).toMatchObject({ stat: "brains", minusSkills: ["bureaucracy", "alphaComplex"] });
    // p22
    expect(byId(SERVICE_GROUPS, "powerServices")).toMatchObject({ stat: "mechanics", minusSkills: ["melee", "demolition"] });
    // p22
    expect(byId(SERVICE_GROUPS, "techServices")).toMatchObject({ stat: "mechanics", minusSkills: ["psychology", "bluff"] });
  });

  it("gives +1 to every Stat exactly twice", () => {
    const tally: Record<string, number> = {};
    for (const g of SERVICE_GROUPS) tally[g.stat] = (tally[g.stat] ?? 0) + 1;
    expect(tally).toEqual({ brains: 2, chutzpah: 2, mechanics: 2, violence: 2 });
  });
});

describe("secret societies (p22 table)", () => {
  it("spot-checks rows", () => {
    // p22, and the p21 example
    expect(byId(SECRET_SOCIETIES, "purge")).toMatchObject({ plusSkill: "demolition", minusSkill: "stealth" });
    // p22
    expect(byId(SECRET_SOCIETIES, "antimutant")).toMatchObject({ plusSkill: "intimidate", minusSkill: "bluff" });
    // p22
    expect(byId(SECRET_SOCIETIES, "freeEnterprise")).toMatchObject({ plusSkill: "bluff", minusSkill: "bureaucracy" });
    // p22
    expect(byId(SECRET_SOCIETIES, "sierraClub")).toMatchObject({ plusSkill: "athletics", minusSkill: "alphaComplex" });
  });

  it("uses each Skill at most once as a bonus and once as a penalty", () => {
    expect(new Set(SECRET_SOCIETIES.map((s) => s.plusSkill)).size).toBe(12);
    expect(new Set(SECRET_SOCIETIES.map((s) => s.minusSkill)).size).toBe(12);
  });
});

describe("mutant powers (pp. 23, 44–45)", () => {
  it("spot-checks rows", () => {
    // p44 list only; absent from the p23 table
    expect(byId(MUTANT_POWERS, "levitation")).toMatchObject({ name: "Levitation", pages: [44] });
    // p23 and p44
    expect(byId(MUTANT_POWERS, "machineEmpathy")).toMatchObject({ name: "Machine Empathy" });
    // p23 and p45
    expect(byId(MUTANT_POWERS, "xRayVision")).toMatchObject({ name: "X-ray Vision", pages: [23, 45] });
  });

  it("marks every summary as an AI draft", () => {
    expect(MUTANT_POWERS.every((m) => m.draft === "ai")).toBe(true);
  });
});

describe("equipment catalogue (pp. 38–42)", () => {
  it("covers every category", () => {
    const tally: Record<string, number> = {};
    for (const i of ITEMS) tally[i.category] = (tally[i.category] ?? 0) + 1;
    expect(tally).toEqual({ armour: 11, app: 4, intel: 6, restraint: 5, misc: 3, drug: 5, weapon: 24 });
  });

  it("includes the starting gear (p21)", () => {
    // p41: Lvl 0, Red–Violet; p29: no Success effect
    expect(catalogueItem("redLaserPistol")).toMatchObject({ level: 0, clearance: "red", kind: "weapon", damageType: "laser-red" });
    expect(catalogueItem("redLaserPistol")?.successEffect).toBeUndefined();
    // p38 and p135: Lvl 1, stops Red lasers but not Orange
    expect(catalogueItem("redReflecArmour")).toMatchObject({ level: 1, clearance: "red", kind: "armour", protects: ["laser-red"] });
  });

  it("spot-checks rows", () => {
    // p40
    expect(catalogueItem("medkit")).toMatchObject({ category: "misc", kind: "other", level: 2, clearance: "orange" });
    // p38: kevlar stops physical attacks only
    expect(catalogueItem("kevlarArmour")).toMatchObject({ level: 3, clearance: "orange", protects: ["physical"] });
    // p38: double armour stops lasers below Ultraviolet and physical
    expect(catalogueItem("doubleArmour")?.protects).toContain("laser-violet");
    expect(catalogueItem("doubleArmour")?.protects).toContain("physical");
    // p38: the Safe stops everything
    expect(catalogueItem("totalSafetyArmour")).toMatchObject({ level: 5, clearance: "blue" });
    expect(catalogueItem("totalSafetyArmour")?.protects).toBeUndefined();
    // p39
    expect(catalogueItem("happyPlace")).toMatchObject({ category: "app", level: 1, clearance: "infrared" });
    // p39
    expect(catalogueItem("torch")).toMatchObject({ category: "intel", level: 0, clearance: "red" });
    // p40
    expect(catalogueItem("zipTies")).toMatchObject({ category: "restraint", level: 1, clearance: "red" });
    // p41
    expect(catalogueItem("thymoglandin")).toMatchObject({ category: "drug", level: 3, clearance: "blue" });
    // p41: Lvl 1, Orange–Violet; p29 also gives Lvl 1
    expect(catalogueItem("orangeLaserRifle")).toMatchObject({ level: 1, clearance: "orange" });
    expect(catalogueItem("redLaserRifle")).toBeUndefined();
    // p37 and p42
    expect(catalogueItem("plasmaGenerator")).toMatchObject({ level: 5, clearance: "violet" });
    // p42: printed as Lvl 18
    expect(catalogueItem("tacnukeGrenade")).toMatchObject({ level: 18, clearance: "violet" });
    // p42
    expect(catalogueItem("truncheon")).toMatchObject({ level: 0, clearance: "infrared", damageType: "physical" });
  });

  it("reflec stops lasers of its own colour or lower (p38)", () => {
    expect(catalogueItem("greenReflecArmour")?.protects).toEqual(["laser-red", "laser-orange", "laser-yellow", "laser-green"]);
  });

  it("returns undefined for unknown ids", () => {
    expect(catalogueItem("notAnItem")).toBeUndefined();
  });

  it("reports item problems", () => {
    const base = { kind: "weapon", clearance: "red", pages: [41] } as const;
    const problems = validateContent({
      serviceGroups: SERVICE_GROUPS,
      secretSocieties: SECRET_SOCIETIES,
      mutantPowers: MUTANT_POWERS,
      items: [
        { ...base, id: "knife", name: "Knife", category: "weapon", level: 1.5, damageType: "physical", successEffect: "Cuts." },
        { ...base, id: "fakeArmour", name: "Fake Armour", category: "armour", level: 1, protects: ["sonic" as "energy"] },
      ],
    });
    expect(problems).toContain("items.knife: bad level 1.5");
    expect(problems).toContain('items.knife: AI-written successEffect must be marked draft "ai"');
    expect(problems).toContain("items.fakeArmour: kind weapon does not match category armour");
    expect(problems).toContain("items.fakeArmour: only armour has protects");
    expect(problems).toContain("items.fakeArmour: protects against sonic, which no weapon deals");
  });
});

describe("random-generation lists", () => {
  it("names are unique single words a clone name accepts", () => {
    expect(new Set(FIRST_NAMES).size).toBe(FIRST_NAMES.length);
    for (const n of FIRST_NAMES) expect(n).toMatch(/^[A-Z][a-z]+$/);
  });

  it("button ideas are unique short sentences, both kinds, marked as AI drafts", () => {
    const texts = BUTTON_IDEAS.map((b) => b.text);
    expect(new Set(texts).size).toBe(texts.length);
    for (const b of BUTTON_IDEAS) {
      expect(b.draft).toBe("ai");
      expect(b.text.length).toBeLessThanOrEqual(120);
      expect(b.text).toMatch(/^[A-Z].*\.$/);
    }
    expect(BUTTON_IDEAS.filter((b) => b.kind === "violence").length).toBeGreaterThanOrEqual(20);
    expect(BUTTON_IDEAS.filter((b) => b.kind === "treason").length).toBeGreaterThanOrEqual(20);
  });
});

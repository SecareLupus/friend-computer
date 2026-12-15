import { describe, expect, it } from "vitest";
import { MUTANT_POWERS, SECRET_SOCIETIES, SERVICE_GROUPS, validateContent } from "./index.js";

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

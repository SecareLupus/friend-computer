import { describe, expect, it } from "vitest";
import { blankCharacter, generateMission, MBDS, referencedRules, RngCursor, seedRng, validMissionPack } from "@friend-computer/core";
import { FIRST_NAMES, importSmgPack, PERFECT_EDITION_MISSIONS, ROOM_TYPES, SECRET_SOCIETIES, SERVICE_GROUPS, sectionsFromTemplate } from "./index.js";

const INPUTS = new Set(["overdog_name", "underdog_name", "sector_name", "mission_name", "place", "my_name", "my_power", "my_gear"]);

describe("Perfect Edition mission pack", () => {
  const pack = PERFECT_EDITION_MISSIONS;

  it("is a valid pack, marked as an AI draft", () => {
    expect(validMissionPack(pack)).toBe(true);
    expect(pack.draft).toBe("ai");
  });

  it("every reference resolves: a rule, an engine input, or a room type that exists", () => {
    const rooms = new Set(ROOM_TYPES.map((r) => r.id));
    const templates = [...Object.values(pack.grammar).flat().map((c) => c.value), ...pack.sections.map((s) => s.expr)];
    for (const t of templates) {
      for (const name of referencedRules(t)) {
        if (name.startsWith("place_")) expect(rooms, name).toContain(name.slice(6));
        else expect(Object.hasOwn(pack.grammar, name) || INPUTS.has(name), name).toBe(true);
      }
    }
  });

  it("has objectives for every society, service group and duty, and every spec's rules exist", () => {
    for (const s of SECRET_SOCIETIES) expect(pack.grammar[`society_${s.id}`]?.length ?? 0, s.id).toBeGreaterThan(0);
    for (const g of SERVICE_GROUPS) expect(pack.grammar[`group_${g.id}`]?.length ?? 0, g.id).toBeGreaterThan(0);
    for (const m of MBDS) expect(pack.grammar[`duty_${m}`]?.length ?? 0, m).toBeGreaterThan(0);
    for (const spec of pack.objectives ?? []) {
      for (const r of spec.rules.filter((x) => !x.includes("<"))) expect(Object.hasOwn(pack.grammar, r), r).toBe(true);
      if (spec.hook !== undefined) expect(Object.hasOwn(pack.grammar, spec.hook), spec.hook).toBe(true);
    }
    // Secret objectives are found in play, each behind a bait note.
    for (const spec of (pack.objectives ?? []).filter((o) => o.visibility === "secret")) expect([spec.delivery, typeof spec.hook]).toEqual(["later", "string"]);
  });

  it("gives a fully loaded Troubleshooter objectives from every direction, public and secret", () => {
    const ann = {
      ...blankCharacter("Ann"),
      id: "c1",
      mbd: "hygieneOfficer" as const,
      secret: { society: "PURGE", mutantPower: "Pyrokinesis", treasonousGear: [{ id: "t1", name: "Cone Rifle", level: 3, kind: "weapon" as const }], evidence: [], favours: [] },
    };
    const m = generateMission(new RngCursor(seedRng("full")), pack, { excludeAi: false, keys: { c1: { society: "purge", group: "rnd" } }, names: FIRST_NAMES, roomNames: {} }, [ann], undefined).mission;
    const mine = m.slots.filter((s) => s.characterId === "c1");
    expect(mine.filter((s) => s.visibility === "public").map((s) => s.title)).toEqual(["Mandatory Bonus Duty: Ann", "Orders: Ann"]);
    expect(mine.filter((s) => s.kind === "objective" && s.visibility === "secret").map((s) => s.title)).toEqual(["Secret society: Ann", "Service group orders: Ann", "Mutant power: Ann", "Treasonous gear: Ann", "Personal: Ann"]);
    expect(mine.filter((s) => s.kind === "hook")).toHaveLength(5);
    expect(m.slots.filter((s) => s.kind === "objective" && s.characterId === undefined)).toHaveLength(2);
    expect(mine.find((s) => s.title.startsWith("Mutant"))?.value).toContain("Pyrokinesis");
    expect(mine.find((s) => s.title.startsWith("Treasonous"))?.value).toContain("Cone Rifle");
  });

  it("generates without a sector, naming rooms generically, with no unexpanded braces", () => {
    const roomNames = Object.fromEntries(ROOM_TYPES.map((r) => [r.id, r.name]));
    for (let i = 0; i < 30; i++) {
      const ann = { ...blankCharacter("Ann"), id: "c1", mbd: "teamLeader" as const, secret: { mutantPower: "Charm", treasonousGear: [{ id: "t", name: "Bomb", level: 2, kind: "weapon" as const }], evidence: [], favours: [] } };
      const m = generateMission(new RngCursor(seedRng(`pe${String(i)}`)), pack, { excludeAi: false, keys: { c1: { society: "purge", group: "plc" } }, names: FIRST_NAMES, roomNames }, [ann], undefined).mission;
      for (const s of m.slots) {
        expect(s.value).not.toMatch(/[{}]/);
        expect(s.value.length).toBeGreaterThan(0);
      }
    }
  });
});

describe("Super Mission Generator import", () => {
  // A tiny stand-in in the generator's format; its real content is never shipped.
  const fixture = `// Generated file
window.PARANOIA_GRAMMARS = {
  "mission": {
    "start": [{ "value": "**{mission_name}**\\n\\n*Mission Briefing* - {briefing_room}\\n\\n*Complications* -\\n  1. {$complication}\\n  2. {$complication}\\n\\nNormal Missions -\\n\\n{$secret_society_mission_duo}", "weight": 1 }],
    "briefing_room": [{ "value": "A plain room.", "weight": 1 }, { "value": "x", "weight": 1 }],
    "complication": [{ "value": "One", "weight": 1 }, { "value": "Two", "weight": 1 }],
    "secret_society_mission_duo": [{ "value": "Do a thing.", "weight": 1 }]
  },
  "names": { "start": [{ "value": "Ann", "weight": 1 }] }
};`;

  it("reads the generator's data as JSON (never executed) and builds titled sections", () => {
    const pack = importSmgPack(fixture);
    if (typeof pack === "string") throw new Error(pack);
    expect(pack.sections.map((s) => [s.title, s.audience])).toEqual([
      ["Mission name", "players"],
      ["Mission Briefing", "players"],
      ["Complications", "gm"],
      ["Complications 2", "gm"],
      ["Normal Missions", "gm"],
    ]);
    expect(pack.objectives?.[0]?.rules).toEqual(["secret_society_mission_duo"]);
    expect(importSmgPack("alert(1)")).toContain("no JSON");
    expect(importSmgPack("{ nope }")).toContain("not valid JSON");
  });

  it("flags known AI-written choices by hash", () => {
    // "x" is not one of them; nothing in the fixture is flagged.
    const pack = importSmgPack(fixture);
    if (typeof pack === "string") throw new Error(pack);
    expect(Object.values(pack.grammar).flat().some((c) => c.ai === true)).toBe(false);
  });

  it("titles numbered list items by their heading", () => {
    expect(sectionsFromTemplate("Clues\n  1. {$clue}\n  2. {$clue}").map((s) => s.title)).toEqual(["Clues", "Clues 2"]);
  });
});

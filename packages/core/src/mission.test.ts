import { describe, expect, it } from "vitest";
import { blankCharacter } from "./character.js";
import { apply } from "./engine.js";
import type { MissionPack } from "./mission.js";
import { projectForPlayer } from "./project.js";
import { createGameState, type GameState } from "./state.js";
import type { Action } from "./types.js";

const gm = { kind: "gm" } as const;
const pack: MissionPack = {
  id: "test",
  name: "Test pack",
  grammar: {
    title: [{ value: "Operation {word}", weight: 1 }],
    word: [{ value: "Alpha", weight: 1 }, { value: "Bravo", weight: 1 }, { value: "Charlie", weight: 1 }, { value: "Delta", weight: 1 }],
    task: [{ value: "Escort {@underdog_name} to {place_vats}.", weight: 1 }, { value: "Find {@underdog_name}.", weight: 1 }],
    trouble: [{ value: "Fire", weight: 1 }, { value: "Flood", weight: 1 }, { value: "Bots", weight: 1 }, { value: "Paperwork", weight: 1 }],
    society_purge: [{ value: "Blow up {place_vats}.", weight: 1 }],
    any: [{ value: "Survive, {my_name}.", weight: 1 }],
    bait: [{ value: "Meet your handler in the ducts above {place_vats}.", weight: 1 }],
    team: [{ value: "Bring back the crate.", weight: 1 }, { value: "Smile.", weight: 1 }, { value: "File reports.", weight: 1 }],
    duty_hygieneOfficer: [{ value: "Keep everyone clean.", weight: 1 }],
  },
  sections: [
    { title: "Mission name", expr: "{title}", audience: "players" },
    { title: "Mission", expr: "{task}", audience: "players" },
    { title: "Complication", expr: "{$trouble}", audience: "gm" },
    { title: "Complication", expr: "{$trouble}", audience: "gm" },
  ],
  objectives: [
    { title: "Team objective", visibility: "public", scope: "team", rules: ["team"], count: 2 },
    { title: "Duty", visibility: "public", scope: "each", rules: ["duty_<duty>"], requires: ["duty"] },
    { title: "Society", visibility: "secret", scope: "each", rules: ["society_<society>"], requires: ["society"], delivery: "later", hook: "bait" },
    { title: "Personal", visibility: "secret", scope: "each", rules: ["any"] },
  ],
};

function run(state: GameState, ...actions: Action[]): GameState {
  let s = state;
  for (const a of actions) {
    const r = apply(s, a);
    if (!r.ok) throw new Error(`${a.type}: ${r.error}`);
    s = r.state;
  }
  return s;
}

function setup(): GameState {
  let s = createGameState("mission");
  s = run(
    s,
    { type: "createCharacter", by: gm, data: { ...blankCharacter("Ann"), owner: "p1", mbd: "hygieneOfficer", secret: { society: "PURGE", treasonousGear: [], evidence: [], favours: [] } } },
    { type: "createCharacter", by: gm, data: { ...blankCharacter("Ben"), owner: "p2" } },
    { type: "setMissionPack", by: gm, pack },
    {
      type: "generateMission",
      by: gm,
      excludeAi: false,
      keys: { c1: { society: "purge" } },
      names: ["Zed"],
      roomNames: { vats: "Food vats" },
    },
  );
  return s;
}

describe("missions (D10)", () => {
  it("generates sections and objectives from every direction; names stay consistent; siblings differ", () => {
    const m = setup().mission!;
    expect(m.slots.map((x) => x.id)).toEqual(["s0", "s1", "s2", "s3", "t0.0", "t0.1", "o1:c1", "o2:c1", "h2:c1", "o3:c1", "o3:c2"]);
    expect(m.slots[0]?.value).toMatch(/^Operation /);
    expect(m.slots[1]?.value).toContain("Zed-");
    expect(m.slots[2]?.value).not.toBe(m.slots[3]?.value);
    expect(m.slots[4]?.value).not.toBe(m.slots[5]?.value);
    expect(m.slots.find((x) => x.id === "o2:c1")?.value).toBe("Blow up the Food vats.");
    expect(m.slots.find((x) => x.id === "o3:c2")?.value).toBe("Survive, Ben.");
    expect(m.memo).not.toHaveProperty("my_name");
  });

  it("re-roll changes a slot, never a locked one; re-roll all keeps locked slots and their names", () => {
    let s = setup();
    const before = s.mission!.slots;
    s = run(s, { type: "rerollMissionSlot", by: gm, slotId: "s0" });
    expect(s.mission!.slots[0]?.value).not.toBe(before[0]?.value);
    s = run(s, { type: "editMissionSlot", by: gm, slotId: "s1", locked: true });
    expect(apply(s, { type: "rerollMissionSlot", by: gm, slotId: "s1" }).ok).toBe(false);
    const locked = s.mission!.slots[1]!.value;
    const all = run(s, { type: "rerollMission", by: gm });
    expect(all.mission!.slots[1]?.value).toBe(locked);
    expect(all.mission!.memo.underdog_name).toBe(s.mission!.memo.underdog_name);
  });

  it("offers three options and takes the GM's pick; the GM can type over a slot and move it between audiences", () => {
    let s = run(setup(), { type: "offerMissionOptions", by: gm, slotId: "s0" });
    const options = s.mission!.slots[0]!.options!;
    expect(options).toHaveLength(3);
    s = run(s, { type: "pickMissionOption", by: gm, slotId: "s0", index: 2 });
    expect(s.mission!.slots[0]).toMatchObject({ value: options[2] });
    expect(s.mission!.slots[0]).not.toHaveProperty("options");
    s = run(s, { type: "editMissionSlot", by: gm, slotId: "s2", value: "Custom trouble", audience: "players" });
    expect(s.mission!.slots[2]).toMatchObject({ value: "Custom trouble", audience: "players" });
  });

  it("issuing, once: public objectives on the sheets and in the briefing; secret ones to each owner alone", () => {
    const s = setup();
    expect(projectForPlayer(s, "p1").briefing).toBeUndefined();
    const r = apply(s, { type: "issueMission", by: gm });
    if (!r.ok) throw new Error(r.error);
    const view = projectForPlayer(r.state, "p2");
    expect(view.briefing?.title).toBe(s.mission!.slots[0]?.value);
    expect(view.briefing?.sections.map((x) => x.title)).toEqual(["Mission", "Team objectives", "Assignments"]);
    expect(view.briefing?.sections[2]?.text).toBe("• Ann: Keep everyone clean.");
    const ann = view.characters.find((c) => c.id === "c1")!;
    expect(ann.objectives).toEqual([s.mission!.slots[4]?.value, s.mission!.slots[5]?.value, "Keep everyone clean."]);
    expect(JSON.stringify(view)).not.toContain("Blow up");
    // The society objective waits behind its bait; only the briefing-time one is on the sheet.
    expect(projectForPlayer(r.state, "p1").secrets.c1?.objectives).toEqual(["Survive, Ann."]);
    const hooks = r.events.filter((e) => e.type === "hookSent");
    expect(hooks.map((e) => [e.audience, e.type === "hookSent" && e.text])).toEqual([[{ kind: "players", playerIds: ["p1"] }, "Meet your handler in the ducts above the Food vats."]]);
    expect(apply(r.state, { type: "issueMission", by: gm }).ok).toBe(false);
    // The GM delivers it when Ann takes the bait: to Ann alone.
    const d = apply(r.state, { type: "deliverObjective", by: gm, slotId: "o2:c1" });
    if (!d.ok) throw new Error(d.error);
    expect(projectForPlayer(d.state, "p1").secrets.c1?.objectives).toEqual(["Survive, Ann.", "Blow up the Food vats."]);
    expect(d.events.map((e) => [e.type, e.audience])).toEqual([["objectiveIssued", { kind: "players", playerIds: ["p1"] }]]);
    expect(apply(d.state, { type: "deliverObjective", by: gm, slotId: "o2:c1" }).ok).toBe(false);
  });

  it("the same seed and choices give the same mission", () => {
    expect(setup().mission).toEqual(setup().mission);
  });

  it("only the GM writes missions; packs are validated", () => {
    expect(apply(setup(), { type: "issueMission", by: { kind: "player", playerId: "p1" } }).ok).toBe(false);
    expect(apply(createGameState("x"), { type: "setMissionPack", by: gm, pack: { ...pack, grammar: { "bad name": [] } } }).ok).toBe(false);
  });
});

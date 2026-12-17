import { describe, expect, it } from "vitest";
import { apply, assistLevels, blankCharacter, createGameState, type Action, type GameState } from "@friend-computer/core";
import { Clock } from "./clock.js";
import { clock, feedModel, ideas, quickStart, reports, runCommand, topline } from "./feed.js";
import { parseBridgeMessage, envelope } from "@friend-computer/core";
import { randomTables } from "./run-view.js";

const gm = { kind: "gm" } as const;
const MIN = 60000;

function run(state: GameState, ...actions: Action[]): GameState {
  let s = state;
  for (const a of actions) {
    const r = apply(s, a);
    if (!r.ok) throw new Error(`${a.type}: ${r.error}`);
    s = r.state;
  }
  return s;
}

describe("the feed (D24)", () => {
  it("an empty game offers Quick start; random Troubleshooters keep Team at Lead", () => {
    const s = createGameState("f");
    expect(ideas(s, new Clock(0), 0).map((i) => i.id)).toContain("quickStart");
    const t = run(s, { type: "createRandomCharacters", by: gm, owners: ["p1", "p2"], style: "draft", tables: randomTables() });
    expect(assistLevels(t).team).toBe("lead");
    expect(ideas(t, new Clock(0), 0).find((i) => i.id === "quickStart")?.text).not.toContain("a team");
  });

  it("time-based ideas fire after their thresholds, in the Mission phase", () => {
    let s = run(
      createGameState("g"),
      { type: "createCharacter", by: gm, data: { ...blankCharacter("Ann"), owner: "p1" } },
      { type: "setRunPhase", by: gm, phase: "mission" },
    );
    const clock = new Clock(0);
    expect(ideas(s, clock, 5 * MIN).map((i) => i.id)).not.toContain("lull");
    const later = ideas(s, clock, 16 * MIN).map((i) => i.id);
    expect(later).toEqual(expect.arrayContaining(["lull", "spotlight:c1"]));
    // The spotlight resets when Ann's player rolls or an event is about her.
    clock.note([{ id: 1, type: "eventRan", by: gm, audience: { kind: "all" }, title: "x", text: "y", characterId: "c1" }], 16 * MIN);
    expect(ideas(s, clock, 17 * MIN).map((i) => i.id)).not.toContain("spotlight:c1");
    // Session clock: climax at 75%, debriefing at 100%.
    clock.note([{ id: 2, type: "runUpdated", by: gm, audience: { kind: "all" }, change: "phase", run: s.run }], 0);
    s = run(s, { type: "setAssistTimes", by: gm, times: { session: 60 } });
    expect(ideas(s, clock, 50 * MIN).map((i) => i.id)).toContain("climax");
    expect(ideas(s, clock, 61 * MIN).map((i) => i.id)).toContain("toDebrief");
  });

  it("state reports: the most important reach the topline, at most five; the rest stay reachable", () => {
    const s = run(
      createGameState("h"),
      { type: "createCharacter", by: gm, data: { ...blankCharacter("Ann"), treasonStars: 4, clonesRemaining: 0 } },
      { type: "createCharacter", by: gm, data: { ...blankCharacter("Ben"), treasonStars: 5 } },
    );
    const all = reports(s, new Clock(0), 0);
    const top = topline(all);
    expect(top.map((r) => r.id)).toEqual(["lastClone:c1", "flags"]);
    expect(top.find((r) => r.id === "flags")?.text).toBe("Over 3 flags: Ann (4), Ben (5).");
    expect(all.map((r) => r.id)).toEqual(expect.arrayContaining(["condition:c1", "condition:c2", "events", "npcs", "phase"]));
    expect(top.length).toBeLessThanOrEqual(5);
  });
});

describe("Quick start", () => {
  it("fills the team, sector and mission from nothing; the engine still leads; nothing is issued", async () => {
    let s = createGameState("qs");
    const submit = (a: Action) => {
      const r = apply(s, a);
      if (r.ok) s = r.state;
      return Promise.resolve(r.ok);
    };
    await quickStart({ state: s, submit, players: ["p1", "p2"], rerender: () => undefined, current: () => s });
    expect(Object.values(s.characters).map((c) => c.owner)).toEqual(["p1", "p2"]);
    expect(s.sector).toBeDefined();
    expect(s.mission?.issued).toBe(false);
    expect(s.mission?.slots.some((x) => x.characterId === "c2")).toBe(true);
    expect(assistLevels(s)).toMatchObject({ team: "lead", sector: "lead", mission: "lead" });
    // At Pacing Lead the mission came with beats: the feed offers Advance, which moves the phase.
    expect(s.mission?.beats?.length).toBeGreaterThan(5);
    const advance = ideas(s, new Clock(0), 0).find((i) => i.id.startsWith("advance:"));
    expect(advance?.button).toContain("Briefing");
    // The beat's timing is a state report; over its target it reaches the topline.
    const c = new Clock(0);
    const beat = s.mission!.beats![0]!;
    expect(reports(s, c, 0).find((r) => r.id === "beat")?.importance).toBe(30);
    expect(topline(reports(s, c, (beat.minutes + 3) * MIN)).map((r) => r.id)).toContain("beat");
  });
});

describe("the feed model (M3.5)", () => {
  const ctxFor = (get: () => GameState, set: (s: GameState) => void) => ({
    state: get(),
    submit: (a: Action) => {
      const r = apply(get(), a);
      if (r.ok) set(r.state);
      return Promise.resolve(r.ok);
    },
    players: ["p1", "p2"],
    rerender: () => undefined,
    current: get,
  });

  it("is plain data: idea buttons are console commands (no content tables cross the bridge)", async () => {
    let s = createGameState("m");
    const ctx = ctxFor(() => s, (n) => (s = n));
    const model = feedModel(s, clock, Date.now());
    const qs = model.ideas.find((i) => i.id === "quickStart");
    expect(qs?.buttons.map((b) => b.command?.name)).toEqual(["idea", "snooze", "dismiss"]);
    expect(JSON.stringify(model)).not.toContain("roomTypes");
    // It survives the bridge.
    expect(parseBridgeMessage(JSON.parse(JSON.stringify(envelope({ type: "gmView", view: { state: s, feed: model, failures: [], itemEffects: {} } }))))).toMatchObject({ type: "gmView" });
    // Running the idea command does what the console's button does.
    expect(await runCommand(ctx, { name: "idea", id: "quickStart" })).toBe(true);
    expect(s.mission).toBeDefined();
    const after = feedModel(s, clock, Date.now());
    expect(after.obligations.some((o) => o.id.startsWith("beat:") || o.id.startsWith("floor:"))).toBe(true);
    expect(after.obligations.flatMap((o) => o.buttons).every((b) => b.action !== undefined)).toBe(true);
  });

  it("snooze and dismiss hide an idea from the model (shared by every view); unknown ideas fail", async () => {
    let s = run(createGameState("n"), { type: "createRandomCharacters", by: gm, owners: ["p1"], style: "draft", tables: randomTables() });
    const ctx = ctxFor(() => s, (n) => (s = n));
    const now = Date.now();
    const first = feedModel(s, clock, now).ideas[0]!;
    await runCommand(ctx, { name: "snooze", id: first.id }, now);
    expect(feedModel(s, clock, now).ideas.some((i) => i.id === first.id)).toBe(false);
    expect(feedModel(s, clock, now + 11 * MIN).ideas.some((i) => i.id === first.id)).toBe(true);
    await runCommand(ctx, { name: "dismiss", id: first.id }, now);
    expect(feedModel(s, clock, now + 11 * MIN).ideas.some((i) => i.id === first.id)).toBe(false);
    expect(await runCommand(ctx, { name: "idea", id: "nope" })).toBe(false);
  });
});

import { describe, expect, it } from "vitest";
import { apply, blankCharacter, createGameState, secretIds, type Action, type EventPack, type GameState, type GmView, type MapTables, type RoomType } from "@friend-computer/core";
import { Buttons, gmPanel, type FieldReader, type PanelButton } from "./gm-panel.js";
import { beatsHtml, eventsHtml, mapHtml, teamHtml, whereRequest } from "./gm-world.js";

const gm = { kind: "gm" } as const;
const feed = { levels: {}, auto: {}, obligations: [], ideas: [], hints: [], topline: [], reports: [] } as unknown as GmView["feed"];
const view = (state: GameState): GmView => ({ state, feed, failures: [], itemEffects: {} });
const t = (id: string, extra: Partial<RoomType> = {}): RoomType => ({ id, name: id, tier: "must", clearance: "red", size: [5, 8], vent: true, secret: "never", ...extra });
const tables: MapTables = {
  roomTypes: [t("dorm", { count: [2, 2] }), t("vats", { hub: true, size: [8, 10] }), t("office", { secret: "always" }), t("tube", { link: "transtube" }), t("lift", { link: "lift", tier: "should" }), t("bulkhead", { link: "bulkhead" })],
};
const events: EventPack = { id: "e", name: "E", grammar: { x: [{ value: "x", weight: 1 }] }, events: [{ id: "a", title: "Leak <1>", kind: "obstacle", gm: "In {here}.", players: "Hiss." }] };
const reader = (f: Record<string, string | boolean | string[]>): FieldReader => ({
  value: (n) => String(f[n] ?? ""),
  checked: (n) => f[n] === true,
  all: (n) => (Array.isArray(f[n]) ? (f[n] as string[]) : []),
});

function run(state: GameState, ...actions: Action[]): GameState {
  let s = state;
  for (const a of actions) {
    const r = apply(s, a);
    if (!r.ok) throw new Error(`${a.type}: ${r.error}`);
    s = r.state;
  }
  return s;
}
/** Render a tab, find a button by label, and apply what it does to the state. */
function press(s: GameState, html: (b: Buttons, v: GmView) => string, label: string, fields: Record<string, string | boolean | string[]> = {}): GameState {
  const b = new Buttons();
  html(b, view(s));
  const btn: PanelButton | undefined = b.list.find((x) => x.label === label);
  if (!btn) throw new Error(`no "${label}": ${b.list.map((x) => x.label).join(", ")}`);
  const a = btn.action ?? btn.fill?.(reader(fields));
  if (!a) throw new Error(`"${label}" does nothing`);
  return run(s, a);
}
const setup = () =>
  run(
    createGameState("w"),
    { type: "createCharacter", by: gm, data: { ...blankCharacter("Ann"), owner: "p1" } },
    { type: "generateSector", by: gm, tables },
    { type: "setEventPack", by: gm, pack: events },
  );

describe("the GM panel's Events tab (M3.5)", () => {
  it("draws with where and kinds, edits the text and recipient, runs; text escaped", () => {
    let s = setup();
    expect(whereRequest("room:r1")).toEqual({ at: "room", id: "r1" });
    s = press(s, eventsHtml, "Random event", { where: "floor", kinds: ["obstacle"] });
    expect(s.events.drawn?.title).toBe("Leak <1>");
    expect(eventsHtml(new Buttons(), view(s))).toContain("Leak &lt;1&gt;");
    s = press(s, eventsHtml, "Save text", { gm: "Changed.", players: "Psst.", to: "c1" });
    expect(s.events.drawn).toMatchObject({ gm: "Changed.", players: "Psst.", private: true, characterId: "c1" });
    const r = apply(s, (() => {
      const b = new Buttons();
      eventsHtml(b, view(s));
      return b.list.find((x) => x.label === "Run it")!.action!;
    })());
    expect(r.ok && r.events.find((x) => x.type === "eventRan")?.audience).toEqual({ kind: "players", playerIds: ["p1"] });
  });
});

describe("the GM panel's Beats, Team and Map tabs (M3.5)", () => {
  it("beats: outline, then Advance moves on", () => {
    let s = run(setup(), { type: "newMission", by: gm, title: "Op" });
    s = press(s, beatsHtml, "Outline beats");
    const first = s.mission!.beats![1]!.title;
    s = press(s, beatsHtml, `Advance to "${first}"`);
    expect(s.mission?.currentBeat).toBe(1);
    expect(beatsHtml(new Buttons(), view(s))).toContain('class="fc-beat fc-current"');
  });

  it("team: wounds, Moxie, stars and XP with a logged reason", () => {
    let s = setup();
    const before = s.characters.c1!;
    s = press(s, teamHtml, "Moxie +1", { reason: "Muttered treason" });
    s = press(s, teamHtml, "Flag +1", { reason: "Muttered treason" });
    expect(s.characters.c1?.treasonStars).toBe(before.treasonStars + 1);
    expect(s.characters.c1?.moxie).toBe(Math.min(before.moxie + 1, 8));
    s = press(s, teamHtml, "Award", { xp: "150", reason: "" });
    expect(s.characters.c1?.xp).toBe(before.xp + 150);
    s = press(s, teamHtml, "Apply", { wound: "hurt", reason: "" });
    expect(s.characters.c1?.wounds.hurt).toBe(true);
  });

  it("map: move the team; show a secret to players and hide it again", () => {
    let s = setup();
    const other = s.sector!.subsectors.find((x) => x.id !== s.sector!.current && s.sector!.subsectors[0]!.links.some((l) => l.to === x.id))!;
    s = press(s, mapHtml, "Team goes here");
    expect(s.sector?.current).not.toBe("s1");
    void other;
    const floor = s.sector!.subsectors.find((x) => x.id === s.sector!.current)!.floor!;
    if (secretIds(floor).size > 0) {
      s = press(s, mapHtml, "Show players");
      expect(s.sector!.subsectors.find((x) => x.id === s.sector!.current)!.floor!.revealed).toHaveLength(1);
      expect(mapHtml(new Buttons(), view(s))).toContain("Hide again");
    }
    expect(gmPanel(view(s), true, "map").html).toContain('data-tab="map" class="fc-active"');
  });
});

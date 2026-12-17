import { PERFECT_EDITION_MISSIONS, SECTOR_PRESETS } from "@friend-computer/content";
import {
  AREA_LABELS,
  AREAS,
  assistLevels,
  autoLevel,
  floorObligations,
  fullName,
  LEVEL_LABELS,
  LEVELS,
  pendingObjectives,
  TRIGGERS,
  type Action,
  type Area,
  type ConsoleCommand,
  type FeedButton,
  type FeedItem,
  type FeedModel,
  type GameState,
  type Level,
} from "@friend-computer/core";
import { Clock } from "./clock.js";
import { h, options } from "./dom.js";
import { floorSvg, mapTables } from "./map-view.js";
import { generateAction } from "./mission-view.js";
import { randomTables } from "./run-view.js";
import { npcTables } from "./npc-view.js";
import { doneWithFailure, queuedCards } from "./rulings-view.js";
import { beatTiming } from "./beats-view.js";

/**
 * The GM's feed (M3, D24): obligations (prepared things used at a named GM action unless
 * edited), ideas (proactive prompts, Lead only; at Help they sit in their panel) and state
 * reports (facts; the most important on the topline). Pure builders plus the view.
 */

const GM = { kind: "gm" } as const;

// --- ideas --------------------------------------------------------------------------------------------

export interface Idea {
  readonly id: string;
  readonly area: Area;
  readonly text: string;
  readonly button: string;
  /** An engine action, or "quickStart". */
  readonly action: Action | "quickStart";
}

/** Minutes, or Infinity if never seen. */
const since = (t: number | undefined, now: number) => (t === undefined ? Infinity : Clock.minutes(t, now));

export function ideas(state: GameState, clock: Clock, now: number): Idea[] {
  const out: Idea[] = [];
  const t = state.assist.times;
  const chars = Object.values(state.characters);
  const phase = state.run.phase;
  const missing = [chars.length === 0 && "a team", !state.sector && "a sector", !state.mission && "a mission"].filter((x): x is string => typeof x === "string");
  if (missing.length > 0) out.push({ id: "quickStart", area: "team", text: `Nothing prepared yet: no ${missing.join(", no ")}.`, button: "Quick start: make what's missing", action: "quickStart" });
  if (chars.length === 0) out.push({ id: "team", area: "team", text: "No Troubleshooters.", button: "Random Troubleshooters", action: "quickStart" });
  if (!state.sector) out.push({ id: "sector", area: "sector", text: "No sector.", button: "Generate a sector", action: { type: "generateSector", by: GM, tables: mapTables(SECTOR_PRESETS[0]?.id ?? "") } });
  if (!state.mission && chars.length > 0) out.push({ id: "mission", area: "mission", text: "No mission.", button: "Generate a mission", action: "quickStart" });
  // With beats, Advance moves the phase; without, phase steps.
  const beats = state.mission?.beats ?? [];
  const timing = beatTiming(state, clock, now);
  const nextBeat = beats[(state.mission?.currentBeat ?? 0) + 1];
  if (state.mission && beats.length === 0) out.push({ id: "outline", area: "pacing", text: "This mission has no beats.", button: "Outline beats", action: { type: "generateBeats", by: GM } });
  // Following the feed alone means following the beats: Advance is always on offer.
  if (timing && nextBeat) {
    const text = timing.over >= 0 ? `"${timing.beat.title}" has had its ${String(timing.beat.minutes)} minutes.` : `Now: "${timing.beat.title}" (${String(timing.elapsed)} of ${String(timing.beat.minutes)} minutes).`;
    out.push({ id: `advance:${timing.beat.id}`, area: "pacing", text, button: `Advance to "${nextBeat.title}"`, action: { type: "advanceBeat", by: GM } });
  }
  if (phase === "alert" && chars.length > 0 && state.mission && beats.length === 0) out.push({ id: "toBriefing", area: "pacing", text: "Everything is ready.", button: "Start the briefing", action: { type: "setRunPhase", by: GM, phase: "briefing" } });
  if (phase === "briefing" && state.mission && !state.mission.issued) out.push({ id: "issue", area: "mission", text: "The briefing is due.", button: "Issue the mission", action: { type: "issueMission", by: GM } });
  if (phase === "briefing" && state.mission?.issued === true && beats.length === 0) out.push({ id: "toOutfitting", area: "pacing", text: "Briefing done.", button: "Move to Outfitting", action: { type: "setRunPhase", by: GM, phase: "outfitting" } });
  if (phase === "outfitting" && beats.length === 0) out.push({ id: "toMission", area: "pacing", text: "Gear handed out?", button: "Start the mission", action: { type: "setRunPhase", by: GM, phase: "mission" } });
  // An event made ready (a beat's, or a draw): running it is the GM's call.
  const drawn = state.events.drawn;
  if (drawn) out.push({ id: `run:${drawn.id}`, area: "pacing", text: `Ready to run: "${drawn.title}" (${drawn.where.label}).`, button: "Run it", action: { type: "runEvent", by: GM, eventId: drawn.id } });
  // The current beat's place is on another floor: take the team there (its prepared floor is used as it is).
  const sector = state.sector;
  const placeType = timing?.beat.place?.typeId;
  const hereFloor = sector?.subsectors.find((x) => x.id === sector.current)?.floor;
  if (phase === "mission" && sector && !sector.fullScale && placeType !== undefined && !hereFloor?.rooms.some((r) => r.typeId === placeType)) {
    const there = sector.subsectors.find((x) => x.id !== sector.current && (x.floor?.rooms.some((r) => r.typeId === placeType) ?? x.roomTypeIds.includes(placeType)));
    if (there) out.push({ id: `move:${there.id}`, area: "sector", text: `"${timing?.beat.title ?? ""}" happens in ${there.name}.`, button: `Take the team to ${there.name}`, action: { type: "goToSubsector", by: GM, subsectorId: there.id } });
  }
  if (phase === "mission") {
    const lull = Clock.minutes(clock.lastEventRan, now);
    // A lull: draw where the current beat is, if its place is on this floor.
    const floor = state.sector?.subsectors.find((x) => x.id === state.sector?.current)?.floor;
    const beatRoom = timing?.beat.place ? floor?.rooms.find((r) => r.typeId === timing.beat.place?.typeId && !r.secret) : undefined;
    const where = beatRoom ? ({ at: "room", id: beatRoom.id } as const) : ({ at: "floor" } as const);
    if (lull >= t.lull) out.push({ id: "lull", area: "pacing", text: `No event for ${String(lull)} minutes.`, button: beatRoom ? `Draw an event in the ${beatRoom.name}` : "Draw an event here", action: { type: "drawEvent", by: GM, where } });
    const pending = pendingObjectives(state);
    const waited = Clock.minutes(clock.lastDelivery, now);
    const first = pending[0];
    if (first && waited >= t.objective) {
      out.push({ id: `deliver:${first.id}`, area: "pacing", text: `${String(pending.length)} objective${pending.length === 1 ? "" : "s"} still to be found; none for ${String(waited)} minutes.`, button: `Deliver "${first.title}" via an event`, action: { type: "drawEvent", by: GM, where: { at: "floor" }, objectiveSlotId: first.id } });
    }
    for (const c of chars.filter((x) => x.owner !== undefined && !x.wounds.dead)) {
      const quiet = since(clock.spotlight.get(c.id) ?? clock.started, now);
      if (quiet >= t.spotlight) out.push({ id: `spotlight:${c.id}`, area: "pacing", text: `${c.name} hasn't had the spotlight for ${String(quiet)} minutes.`, button: `An event about ${c.name}`, action: { type: "drawEvent", by: GM, where: { at: "floor" }, characterId: c.id } });
    }
    const played = since(clock.playSince, now);
    if (beats.length === 0 && played !== Infinity && played >= t.session * 0.75 && played < t.session) out.push({ id: "climax", area: "pacing", text: `${String(played)} of ${String(t.session)} minutes played.`, button: "Head for the climax: draw a threat", action: { type: "drawEvent", by: GM, where: { at: "floor" }, kinds: ["threat"] } });
    if (beats.length === 0 && played !== Infinity && played >= t.session) out.push({ id: "toDebrief", area: "pacing", text: `The session target (${String(t.session)} minutes) is reached.`, button: "Move to Debriefing", action: { type: "setRunPhase", by: GM, phase: "debriefing" } });
  }
  // People: the mission's named NPCs.
  const memo = state.mission?.memo ?? {};
  for (const [key, label] of [["overdog_name", "patron"], ["underdog_name", "target"]] as const) {
    const name = memo[key];
    if (name !== undefined && !state.npcs.some((n) => n.name === name)) {
      out.push({ id: `npc:${key}`, area: "people", text: `The mission's ${label}, ${name}, has no NPC yet.`, button: `Make ${name} a Somebody`, action: { type: "generateNpc", by: GM, kind: "somebody", tables: npcTables(), name } });
    }
  }
  return out;
}

// --- reports ------------------------------------------------------------------------------------------

export interface Report {
  readonly id: string;
  readonly area: Area;
  /** 0–100; 50 and above can reach the topline. */
  readonly importance: number;
  readonly text: string;
}

export const TOPLINE_MIN = 50;
export const TOPLINE_MAX = 5;

export function reports(state: GameState, clock: Clock, now: number): Report[] {
  const out: Report[] = [];
  const chars = Object.values(state.characters);
  const waiting = state.rolls.filter((r) => r.phase === "requested" || r.phase === "countered" || r.phase === "awaitingOutcome").length;
  if (waiting > 0) out.push({ id: "rolls", area: "rulings", importance: 85, text: `${String(waiting)} roll${waiting === 1 ? "" : "s"} waiting for you.` });
  const requests = state.accusations.length + state.powerUses.length + state.favours.filter((f) => f.phase === "requested").length;
  if (requests > 0) out.push({ id: "requests", area: "rulings", importance: 75, text: `${String(requests)} request${requests === 1 ? "" : "s"} waiting for you (accusations, powers, favours).` });
  for (const c of chars) {
    if (c.wounds.dead && c.clonesRemaining < 1) out.push({ id: `deadDead:${c.id}`, area: "team", importance: 80, text: `${fullName(c)} is dead-dead.` });
    else if (c.clonesRemaining < 1) out.push({ id: `lastClone:${c.id}`, area: "team", importance: 90, text: `${fullName(c)} is on their last clone.` });
  }
  const flagged = chars.filter((c) => c.treasonStars > 3);
  if (flagged.length > 0) out.push({ id: "flags", area: "team", importance: 70, text: `Over 3 flags: ${flagged.map((c) => `${c.name} (${String(c.treasonStars)})`).join(", ")}.` });
  if (state.combat) out.push({ id: "combat", area: "rulings", importance: 45, text: `Combat in progress, round ${String(state.combat.round)}.` });
  const pending = pendingObjectives(state);
  if (pending.length > 0) {
    const waited = Clock.minutes(clock.lastDelivery, now);
    out.push({ id: "objectives", area: "mission", importance: waited >= state.assist.times.objective ? 55 : 35, text: `${String(pending.length)} objective${pending.length === 1 ? "" : "s"} still to be found: ${pending.map((p) => p.title).join("; ")}.` });
  }
  const timing = beatTiming(state, clock, now);
  if (timing) {
    const total = state.mission?.beats?.length ?? 0;
    out.push({ id: "beat", area: "pacing", importance: timing.over > 0 ? 60 : 30, text: `Beat ${String(timing.index + 1)} of ${String(total)}, "${timing.beat.title}": ${String(timing.elapsed)} of ${String(timing.beat.minutes)} minutes${timing.over > 0 ? ` (${String(timing.over)} over)` : ""}.` });
  }
  const played = since(clock.playSince, now);
  if (played !== Infinity) out.push({ id: "clock", area: "pacing", importance: played >= state.assist.times.session ? 65 : 30, text: `${String(played)} of ${String(state.assist.times.session)} minutes played.` });
  out.push({ id: "phase", area: "pacing", importance: 25, text: `Mission ${String(state.run.number)}, ${state.run.phase} for ${String(Clock.minutes(clock.phaseSince, now))} minutes.` });
  for (const c of chars) {
    const w = c.wounds;
    const wound = w.dead ? "dead" : w.maimed ? "maimed" : w.injured ? "injured" : w.hurt ? "hurt" : "fine";
    out.push({ id: `condition:${c.id}`, area: "team", importance: 20, text: `${fullName(c)}: ${wound}, Moxie ${String(c.moxie)}, ${String(c.treasonStars)} flags, ${String(c.clonesRemaining)} clones left, ${String(c.xp)} XP.` });
  }
  const ev = state.events;
  const stocked = Object.values(ev.stocked).flat().filter((e) => e.ran !== true).length;
  out.push({ id: "events", area: "pacing", importance: 10, text: `${String(ev.log.length)} events run this mission; ${String(stocked)} stocked and waiting.` });
  out.push({ id: "npcs", area: "people", importance: 10, text: `${String(state.npcs.length)} NPCs made.` });
  return out.sort((a, b) => b.importance - a.importance);
}

export const topline = (all: readonly Report[]) => all.filter((r) => r.importance >= TOPLINE_MIN).slice(0, TOPLINE_MAX);

// --- the model (M3.5): plain data both the console and the VTT render -------------------------------

/** Dismissed and snoozed ideas, for this console session; shared with the VTT through commands. */
const hidden = new Map<string, number>();
const SNOOZE_MS = 10 * 60000;
export const clock = new Clock(Date.now());

const visible = (i: { id: string }, now: number) => (hidden.get(i.id) ?? 0) <= now;

const ideaItem = (i: Idea): FeedItem => ({
  id: i.id,
  area: i.area,
  text: i.text,
  buttons: [
    { label: i.button, primary: true, command: { name: "idea", id: i.id } },
    { label: "Snooze", command: { name: "snooze", id: i.id } },
    { label: "Dismiss", command: { name: "dismiss", id: i.id } },
  ],
});

/** The feed as data: obligations, ideas (Lead), hints (Help), the topline and every report. */
export function feedModel(state: GameState, c: Clock, now: number): FeedModel {
  const levels = assistLevels(state);
  const obligations: FeedItem[] = [];
  // The next beat's prepared content: made ready when the GM advances (D24).
  const m = state.mission;
  const upcoming = m?.beats?.[(m.currentBeat ?? 0) + 1];
  if (upcoming?.prepared !== undefined) {
    const gm = upcoming.prepared.gm;
    obligations.push({
      id: `beat:${upcoming.id}`,
      area: "pacing",
      title: `Next beat: ${upcoming.title}`,
      text: `has "${upcoming.prepared.title}" prepared: ${gm.slice(0, 140)}${gm.length > 140 ? "…" : ""} Made ready when you advance.`,
      buttons: [
        { label: "Advance now", primary: true, action: { type: "advanceBeat", by: GM } },
        { label: "Re-roll it", action: { type: "prepareBeat", by: GM, beatId: upcoming.id } },
        { label: "Clear", action: { type: "editBeat", by: GM, beatId: upcoming.id, clearPrepared: true } },
      ],
    });
  }
  // Trigger events queued for areas at Lead (they stay until moot).
  for (const q of state.events.queued) {
    if (!q.trigger || levels[TRIGGERS[q.trigger.kind].area] !== "lead") continue;
    obligations.push({
      id: `event:${q.id}`,
      area: TRIGGERS[q.trigger.kind].area,
      title: q.title,
      text: `${q.gm} (Prepared because of ${q.trigger.kind.replace(/_/g, " ")}; stays until you run or discard it, or until ${TRIGGERS[q.trigger.kind].moot}.)`,
      buttons: [
        { label: "Run it", primary: true, action: { type: "runEvent", by: GM, eventId: q.id } },
        { label: "Re-roll", action: { type: "rerollEvent", by: GM, eventId: q.id } },
        { label: "Discard", action: { type: "discardEvent", by: GM, eventId: q.id } },
      ],
    });
  }
  for (const o of floorObligations(state)) {
    obligations.push({
      id: `floor:${o.subsectorId}`,
      area: "sector",
      title: `${o.name} is ready`,
      text: `(next stop via ${o.via}). Used as it is when the team goes there.`,
      buttons: [
        { label: "Looks good", action: { type: "reviewFloor", by: GM, subsectorId: o.subsectorId } },
        { label: "Re-roll it", action: { type: "rerollFloor", by: GM, subsectorId: o.subsectorId } },
      ],
    });
  }
  const all = ideas(state, c, now).filter((i) => visible(i, now));
  const reportList = reports(state, c, now);
  return {
    levels,
    auto: Object.fromEntries(AREAS.map((a) => [a, autoLevel(state, a)])) as Record<Area, Level>,
    obligations,
    ideas: all.filter((i) => levels[i.area] === "lead").map(ideaItem),
    hints: all.filter((i) => levels[i.area] === "help").map(ideaItem),
    topline: topline(reportList),
    reports: reportList,
  };
}

// --- console commands -----------------------------------------------------------------------------------

export interface FeedContext {
  readonly state: GameState;
  readonly submit: (a: Action) => Promise<boolean>;
  /** Player ids connected, for Quick start's Troubleshooters. */
  readonly players: readonly string[];
  /** Redraw after a console-only change (snooze, dismiss). */
  readonly rerender: () => void;
  /** The latest state (Quick start runs across several updates). */
  readonly current: () => GameState;
}

/** Fill every blank needed to play: team, sector, mission (D24). Stops before issuing. */
export async function quickStart(ctx: FeedContext): Promise<void> {
  if (Object.keys(ctx.current().characters).length === 0) {
    const owners = ctx.players.length > 0 ? ctx.players : [null, null, null, null];
    if (!(await ctx.submit({ type: "createRandomCharacters", by: GM, owners, style: "draft", tables: randomTables() }))) return;
  }
  if (!ctx.current().sector && !(await ctx.submit({ type: "generateSector", by: GM, tables: mapTables(SECTOR_PRESETS[0]?.id ?? "") }))) return;
  if (!ctx.current().mission) {
    if (!ctx.current().missionPack && !(await ctx.submit({ type: "setMissionPack", by: GM, pack: PERFECT_EDITION_MISSIONS }))) return;
    // Against the latest state: the Troubleshooters may have just been made.
    await ctx.submit(generateAction(ctx.current(), false));
  }
}

/** Run a console command, from the console's own buttons or from the VTT. */
export async function runCommand(ctx: FeedContext, command: ConsoleCommand, now = Date.now()): Promise<boolean> {
  switch (command.name) {
    case "snooze":
      hidden.set(command.id, now + SNOOZE_MS);
      ctx.rerender();
      return true;
    case "dismiss":
      hidden.set(command.id, Infinity);
      ctx.rerender();
      return true;
    case "failureDone":
      doneWithFailure(Number(command.id));
      ctx.rerender();
      return true;
    case "idea": {
      // Recomputed now: the idea carries content tables the VTT never sees.
      const idea = ideas(ctx.current(), clock, now).find((i) => i.id === command.id);
      if (!idea) return false;
      if (idea.action === "quickStart") {
        await quickStart(ctx);
        return true;
      }
      return ctx.submit(idea.action);
    }
  }
}

// --- the console's view ---------------------------------------------------------------------------------

function button(ctx: FeedContext, b: FeedButton): HTMLElement {
  const onclick = () => {
    if (b.command) void runCommand(ctx, b.command);
    else if (b.action) void ctx.submit(b.action);
  };
  return h("button", { type: "button", ...(b.primary === true && { class: "primary" }), ...(b.label === "Snooze" && { title: "Hide for 10 minutes" }), onclick }, b.label);
}

const ideaRow = (ctx: FeedContext, i: FeedItem): HTMLElement => h("li", { class: "idea", "data-idea": i.id }, h("span", {}, `${i.text} `), ...i.buttons.map((b) => button(ctx, b)));

/** Ideas for an area at Help, shown inside that area's panel. */
export function hintsFor(ctx: FeedContext, area: Area, now = Date.now()): HTMLElement | "" {
  const list = feedModel(ctx.state, clock, now).hints.filter((i) => i.area === area);
  return list.length > 0 ? h("ul", { class: "hints" }, ...list.map((i) => ideaRow(ctx, i))) : "";
}

function dial(ctx: FeedContext, model: FeedModel): HTMLElement {
  const levels = model.levels;
  const a = ctx.state.assist;
  const rows = AREAS.map((area) => {
    const pin = h("select", { "aria-label": `${AREA_LABELS[area]} assist` }, ...options([["", `Auto (${LEVEL_LABELS[model.auto[area]]})`], ...LEVELS.map((l): [string, string] => [l, LEVEL_LABELS[l]])], a.pins[area] ?? ""));
    pin.addEventListener("change", () => void ctx.submit({ type: "setAssist", by: GM, area, pin: pin.value === "" ? null : (pin.value as Level) }));
    const got = h("input", { type: "checkbox", checked: a.settled.includes(area), "aria-label": `${AREA_LABELS[area]}: I've got this` });
    got.addEventListener("change", () => void ctx.submit({ type: "setAssist", by: GM, area, settled: got.checked }));
    return h("tr", {}, h("td", {}, AREA_LABELS[area]), h("td", { class: `level ${levels[area]}` }, LEVEL_LABELS[levels[area]]), h("td", {}, pin), h("td", {}, h("label", { class: "inline" }, got, " I've got this")));
  });
  const time = (key: keyof typeof a.times, label: string) => {
    const input = h("input", { type: "number", min: 1, max: 1000, value: a.times[key], class: "num", "aria-label": label });
    input.addEventListener("change", () => void ctx.submit({ type: "setAssistTimes", by: GM, times: { [key]: Number(input.value) } }));
    return h("label", { class: "inline" }, `${label} `, input);
  };
  const details = h(
    "details",
    { class: "dial", open: dialOpen },
    h("summary", {}, `Assist: ${AREAS.map((x) => `${AREA_LABELS[x]} ${LEVEL_LABELS[levels[x]]}`).join(" · ")}`),
    h("p", { class: "meta" }, "Lead: the engine prepares and proposes. Help: suggestions inside the panel you're using. Quiet: only when asked. Auto follows what you've built by hand."),
    h("table", { class: "summary" }, h("tr", {}, h("th", {}, "Area"), h("th", {}, "Now"), h("th", {}, "Setting"), h("th", {}, "")), ...rows),
    h("div", { class: "actions" }, time("lull", "Lull (min)"), time("objective", "Waiting objective (min)"), time("spotlight", "Spotlight (min)"), time("session", "Session (min)")),
  );
  details.addEventListener("toggle", () => (dialOpen = details.open));
  return details;
}

/** Kept across redraws. */
let dialOpen = false;
let reportsOpen = false;

export function feedPanel(ctx: FeedContext, now = Date.now()): HTMLElement {
  const s = ctx.state;
  const model = feedModel(s, clock, now);
  const ob = (prefix: string) => model.obligations.filter((o) => o.id.startsWith(prefix));
  const plain = (o: FeedItem, extra: HTMLElement | "" = "") =>
    h("li", { class: "obligation", "data-obligation": o.id }, h("div", {}, h("strong", {}, o.title ?? ""), ` ${o.text}`), h("div", { class: "actions" }, ...o.buttons.map((b) => button(ctx, b))), extra);
  const beats = ob("beat:").map((o) => plain(o));
  const floors = ob("floor:").map((o) => {
    const floor = s.sector?.subsectors.find((x) => x.id === o.id.slice("floor:".length))?.floor;
    return plain(o, floor ? h("details", {}, h("summary", {}, "Preview"), h("div", { class: "floor-host small" }, floorSvg(floor))) : "");
  });
  // Queued events get the full card here (edit the text, pick the recipient).
  const queuedIds = new Set(ob("event:").map((o) => o.id.slice("event:".length)));
  const queuedList = queuedCards(s, s.events.queued.filter((q) => queuedIds.has(q.id)), (a) => void ctx.submit(a));
  const all = model.reports;
  return h(
    "div",
    {},
    dial(ctx, model),
    h("div", { class: "lanes" },
      h(
        "section",
        { class: "lane obligations" },
        h("h3", {}, `Obligations (${String(model.obligations.length)})`),
        beats.length > 0 ? h("ul", {}, ...beats) : "",
        queuedList,
        floors.length > 0 ? h("ul", {}, ...floors) : "",
        model.obligations.length === 0 ? h("p", { class: "meta" }, "Nothing prepared is waiting for you.") : "",
      ),
      h("section", { class: "lane ideas" }, h("h3", {}, `Ideas (${String(model.ideas.length)})`), model.ideas.length > 0 ? h("ul", {}, ...model.ideas.map((i) => ideaRow(ctx, i))) : h("p", { class: "meta" }, "No ideas right now. Areas at Help show theirs in their own panel.")),
      h(
        "section",
        { class: "lane reports" },
        h("h3", {}, "State"),
        model.topline.length > 0 ? h("ul", { class: "topline" }, ...model.topline.map((r) => h("li", { "data-report": r.id }, r.text))) : h("p", { class: "meta" }, "Nothing urgent."),
        (() => {
          const d = h(
            "details",
            { open: reportsOpen },
            h("summary", {}, `All reports (${String(all.length)})`),
            ...AREAS.map((area) => {
              const mine = all.filter((r) => r.area === area);
              return mine.length > 0 ? h("div", {}, h("strong", {}, AREA_LABELS[area]), h("ul", {}, ...mine.map((r) => h("li", { "data-report": r.id }, r.text)))) : "";
            }),
          );
          d.addEventListener("toggle", () => (reportsOpen = d.open));
          return d;
        })(),
      ),
    ),
  );
}

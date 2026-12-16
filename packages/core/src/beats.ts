import { assistLevels } from "./assist.js";
import { drawEvent, resolveWhere, type EventCard, type WhereRequest } from "./event.js";
import { RUN_PHASES, type RunPhase } from "./run.js";
import { RngCursor } from "./rng.js";
import type { GameState } from "./state.js";
import type { Mission } from "./mission.js";
import type { Action, ContentEventBody } from "./types.js";

/**
 * Beats (M3 Phase C, D24): an outline of the mission with target times, so a plan the GM is
 * still working out gets help that fits it. The generator proposes beats from the mission;
 * the GM writes, edits, locks, reorders or ignores them. "Advance" is the GM's action: the
 * next beat's prepared event becomes the drawn card (made ready, not posted) and the run's
 * phase follows. At Pacing Lead the beat after the current one is prepared ahead, as an
 * obligation. The shape (Alert → Briefing → Outfitting → legs → reveal → climax →
 * Debriefing) follows p14's phases; the legs, reveal and climax are ours.
 */

export const BEAT_KINDS = ["alert", "briefing", "outfitting", "leg", "reveal", "climax", "debriefing"] as const;
export type BeatKind = (typeof BEAT_KINDS)[number];
export const BEAT_LABELS: Record<BeatKind, string> = {
  alert: "Alert",
  briefing: "Briefing",
  outfitting: "Outfitting",
  leg: "Leg",
  reveal: "The complication",
  climax: "Climax",
  debriefing: "Debriefing",
};
const BEAT_PHASE: Record<BeatKind, RunPhase> = {
  alert: "alert",
  briefing: "briefing",
  outfitting: "outfitting",
  leg: "mission",
  reveal: "mission",
  climax: "mission",
  debriefing: "debriefing",
};
/** Share of the session per beat (ours). */
const WEIGHT: Record<BeatKind, number> = { alert: 2, briefing: 8, outfitting: 8, leg: 14, reveal: 10, climax: 18, debriefing: 12 };
/** Topic of the event a beat prepares; legs draw an ordinary event at their place. */
const BEAT_TOPIC: Partial<Record<BeatKind, string>> = { reveal: "beat_reveal", climax: "beat_climax" };

export interface BeatPlace {
  readonly typeId: string;
  readonly label: string;
}

export interface Beat {
  readonly id: string;
  readonly kind: BeatKind;
  readonly title: string;
  readonly notes: string;
  readonly place?: BeatPlace;
  readonly minutes: number;
  readonly locked: boolean;
  /** Prepared content: an event made ready when the GM advances to this beat. */
  readonly prepared?: EventCard;
}

export const MAX_BEATS = 30;
const MAX_TEXT = 2000;

const phaseOf = (b: Beat): RunPhase => BEAT_PHASE[b.kind];

/** Places the mission's text named (`{place_<room>}`, memoised as it was generated), in order of first use. */
export function missionPlaces(state: GameState, mission: Mission): BeatPlace[] {
  return Object.keys(mission.memo)
    .filter((k) => k.startsWith("place_"))
    .map((k) => {
      const typeId = k.slice("place_".length);
      return { typeId, label: state.sector?.roomTypes[typeId]?.name ?? mission.roomNames[typeId] ?? typeId };
    });
}

const slotText = (mission: Mission, re: RegExp) => mission.slots.find((s) => s.kind === "section" && re.test(s.title))?.value ?? "";

/** The proposed outline, sized to the session (minutes rounded to 5). */
export function planBeats(state: GameState, mission: Mission): Omit<Beat, "id">[] {
  const places = missionPlaces(state, mission).slice(0, 3);
  const legs: Omit<Beat, "id" | "minutes">[] =
    places.length > 0
      ? places.map((p, i) => ({ kind: "leg", title: `Leg ${String(i + 1)}: to the ${p.label}`, notes: "", place: p, locked: false }))
      : [
          { kind: "leg", title: "Leg 1: setting out", notes: "", locked: false },
          { kind: "leg", title: "Leg 2: closing in", notes: "", locked: false },
        ];
  const last = places[places.length - 1];
  const beats: Omit<Beat, "id" | "minutes">[] = [
    { kind: "alert", title: "Alert: the team is summoned", notes: "", locked: false },
    { kind: "briefing", title: "Briefing", notes: "Issue the mission.", locked: false },
    { kind: "outfitting", title: "Outfitting", notes: "", locked: false },
    ...legs,
    { kind: "reveal", title: "The complication", notes: slotText(mission, /complication/i), locked: false, ...(last && { place: last }) },
    { kind: "climax", title: "Climax", notes: slotText(mission, /objective|goal|task/i), locked: false, ...(last && { place: last }) },
    { kind: "debriefing", title: "Debriefing", notes: "Votes, scoring, rewards.", locked: false },
  ];
  const total = beats.reduce((n, b) => n + WEIGHT[b.kind], 0);
  const session = state.assist.times.session;
  return beats.map((b) => ({ ...b, minutes: Math.max(5, Math.round((session * WEIGHT[b.kind]) / total / 5) * 5) }));
}

function whereFor(state: GameState, beat: Beat): WhereRequest {
  const sector = state.sector;
  const floor = sector?.subsectors.find((s) => s.id === sector.current)?.floor;
  const room = beat.place ? floor?.rooms.find((r) => r.typeId === beat.place?.typeId && !r.secret) : undefined;
  return room ? { at: "room", id: room.id } : { at: "floor" };
}

/** Draw the event a beat prepares; undefined for beats that prepare none or when nothing fits. */
export function prepareBeat(rng: RngCursor, state: GameState, beat: Beat, id: string, exclude?: string): EventCard | undefined {
  if (!["leg", "reveal", "climax"].includes(beat.kind)) return undefined;
  const pack = state.events.pack;
  if (!pack) return undefined;
  const where = resolveWhere(rng, state.sector, whereFor(state, beat));
  if (typeof where === "string") return undefined;
  const topic = BEAT_TOPIC[beat.kind];
  const card = drawEvent(rng, { state, pack, where, ...(topic !== undefined && { topic }), mayDeliver: false }, id, exclude);
  return typeof card === "string" ? undefined : card;
}

/** At Pacing Lead, prepare the beat after the current one if it has nothing yet (D24). */
export function prepareAhead(state: GameState): GameState {
  const m = state.mission;
  const beats = m?.beats;
  if (!m || !beats || assistLevels(state).pacing !== "lead") return state;
  const i = (m.currentBeat ?? 0) + 1;
  const next = beats[i];
  if (!next || next.prepared) return state;
  const rng = new RngCursor(state.rng);
  const card = prepareBeat(rng, state, next, `e${String(state.events.nextId)}`);
  if (!card) return state;
  const updated = beats.map((b, k) => (k === i ? { ...b, prepared: card } : b));
  return { ...state, rng: rng.state, mission: { ...m, beats: updated }, events: { ...state.events, nextId: state.events.nextId + 1 } };
}

// --- actions ----------------------------------------------------------------------------------------

type BeatAction = Extract<Action, { type: "generateBeats" | "editBeat" | "addBeat" | "removeBeat" | "moveBeat" | "prepareBeat" | "advanceBeat" }>;

export function applyBeatAction(state: GameState, action: BeatAction): { state: GameState; content: readonly ContentEventBody[] } | string {
  if (action.by.kind !== "gm") return "only the GM plans beats";
  const m = state.mission;
  if (!m) return "generate or write a mission first";
  const gm = { kind: "gm" } as const;
  const beats = m.beats ?? [];
  const current = m.currentBeat ?? 0;
  const done = (s: GameState, change: string, extra: readonly ContentEventBody[] = []) => ({
    state: s,
    content: [{ type: "missionUpdated" as const, by: action.by, audience: gm, change }, ...extra],
  });
  const withBeats = (next: readonly Beat[], cur = current, s: GameState = state): GameState => ({ ...s, mission: { ...(s.mission ?? m), beats: next, currentBeat: Math.max(0, Math.min(cur, next.length - 1)) } });
  const find = (id: string) => beats.findIndex((b) => b.id === id);
  let nextId = state.events.nextId;
  const beatId = () => `b${String(nextId++)}`;
  switch (action.type) {
    case "generateBeats": {
      const plan = planBeats(state, m);
      const next: Beat[] = plan.map((b, i) => {
        const old = beats[i];
        return old?.locked === true ? old : { ...b, id: beatId() };
      });
      const s = withBeats(next, 0, { ...state, events: { ...state.events, nextId } });
      return done(prepareAhead(s), "beats");
    }
    case "editBeat": {
      const i = find(action.beatId);
      const b = beats[i];
      if (!b) return `no beat ${action.beatId}`;
      for (const t of [action.title, action.notes]) if (t !== undefined && (typeof t !== "string" || t.length > MAX_TEXT)) return "text too long";
      if (action.minutes !== undefined && (!Number.isInteger(action.minutes) || action.minutes < 0 || action.minutes > 600)) return "minutes must be 0–600";
      let place = b.place;
      if (action.placeTypeId === null) place = undefined;
      else if (action.placeTypeId !== undefined) place = { typeId: action.placeTypeId, label: state.sector?.roomTypes[action.placeTypeId]?.name ?? m.roomNames[action.placeTypeId] ?? action.placeTypeId };
      const { place: _p, prepared: _r, ...rest } = b;
      void [_p, _r];
      const edited: Beat = {
        ...rest,
        ...(action.title !== undefined && { title: action.title }),
        ...(action.notes !== undefined && { notes: action.notes }),
        ...(action.minutes !== undefined && { minutes: action.minutes }),
        ...(action.locked !== undefined && { locked: action.locked }),
        ...(place && { place }),
        ...(b.prepared && action.clearPrepared !== true && { prepared: b.prepared }),
      };
      return done(withBeats(beats.map((x, k) => (k === i ? edited : x))), "beat edited");
    }
    case "addBeat": {
      if (beats.length >= MAX_BEATS) return `at most ${String(MAX_BEATS)} beats`;
      if (!BEAT_KINDS.includes(action.kind)) return "unknown beat kind";
      const at = action.afterId === undefined ? beats.length : find(action.afterId) + 1;
      if (at === 0 && action.afterId !== undefined) return `no beat ${action.afterId}`;
      const beat: Beat = { id: beatId(), kind: action.kind, title: action.title?.slice(0, MAX_TEXT) ?? BEAT_LABELS[action.kind], notes: "", minutes: 10, locked: false };
      const next = [...beats.slice(0, at), beat, ...beats.slice(at)];
      return done(withBeats(next, at <= current && beats.length > 0 ? current + 1 : current, { ...state, events: { ...state.events, nextId } }), "beat added");
    }
    case "removeBeat": {
      const i = find(action.beatId);
      if (i < 0) return `no beat ${action.beatId}`;
      return done(withBeats(beats.filter((_, k) => k !== i), i < current ? current - 1 : current), "beat removed");
    }
    case "moveBeat": {
      const i = find(action.beatId);
      const j = i + (action.delta < 0 ? -1 : 1);
      if (i < 0 || j < 0 || j >= beats.length) return "can't move it there";
      const next = [...beats];
      [next[i], next[j]] = [next[j] as Beat, next[i] as Beat];
      return done(withBeats(next, current === i ? j : current === j ? i : current), "beat moved");
    }
    case "prepareBeat": {
      const i = find(action.beatId);
      const b = beats[i];
      if (!b) return `no beat ${action.beatId}`;
      const rng = new RngCursor(state.rng);
      const card = prepareBeat(rng, state, b, `e${String(nextId)}`, b.prepared?.specId);
      if (!card) return "nothing to prepare for this beat";
      const s = withBeats(beats.map((x, k) => (k === i ? { ...x, prepared: card } : x)), current, { ...state, rng: rng.state, events: { ...state.events, nextId: nextId + 1 } });
      return done(s, "beat prepared");
    }
    case "advanceBeat": {
      const i = current + 1;
      const b = beats[i];
      if (!b) return beats.length === 0 ? "no beats yet" : "this is the last beat";
      // The prepared event is made ready (the drawn card), not posted (D24).
      let events = state.events;
      if (b.prepared) {
        const { options: _o, ...rest } = events;
        void _o;
        events = { ...rest, drawn: b.prepared };
      }
      const { prepared: _p, ...kept } = b;
      void _p;
      let s: GameState = { ...withBeats(beats.map((x, k) => (k === i ? kept : x)), i), events };
      const extra: ContentEventBody[] = [];
      const phase = phaseOf(b);
      if (phase !== state.run.phase && RUN_PHASES.includes(phase)) {
        const run = { ...state.run, phase };
        s = { ...s, run };
        extra.push({ type: "runUpdated", by: action.by, audience: { kind: "all" }, change: "phase", run });
      }
      return done(prepareAhead(s), "beat", extra);
    }
  }
}

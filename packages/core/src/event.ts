import type { CharacterId } from "./character.js";
import { Expander, validGrammar, type ExpandTrace, type Grammar } from "./grammar.js";
import { HALLWAY_WIDTHS, type Floor, type HallwayKind, type Room, type Sector, type Subsector } from "./map.js";
import { RngCursor } from "./rng.js";
import { assistLevels } from "./assist.js";
import type { GameState } from "./state.js";
import type { Action, ContentEventBody } from "./types.js";

/**
 * Random events (M2.5, D23). The book has no event table; it asks the GM to keep things
 * moving (p108) and punish boredom (p114). Events come from a pack (grammar + specs), fit
 * where the team is (hallway kind, duct, room type, or anywhere), and are proposals the GM
 * re-rolls, picks from three, edits and runs. Some events are vehicles for a pending
 * "found in play" objective. Floors can be stocked with events (GM-only markers). All
 * drawing is on the game RNG; everything here is GM-only until an event is run.
 */

export const EVENT_KINDS = ["ambient", "obstacle", "threat", "opportunity", "computer"] as const;
export type EventKind = (typeof EVENT_KINDS)[number];
export const EVENT_KIND_LABELS: Record<EventKind, string> = {
  ambient: "Ambient",
  obstacle: "Obstacle",
  threat: "Threat",
  opportunity: "Opportunity",
  computer: "The Computer",
};
/** Default mix (D23). */
export const EVENT_KIND_WEIGHTS: Record<EventKind, number> = { ambient: 30, obstacle: 25, threat: 15, opportunity: 15, computer: 15 };
export const DEFAULT_DELIVERY_CHANCE = 33;
/** Stocking density (D23): one event per this many hallways / rooms, on average. */
export const STOCK_HALLS_PER_EVENT = 3;
export const STOCK_ROOMS_PER_EVENT = 4;

export interface EventSpec {
  readonly id: string;
  readonly title: string;
  readonly kind: EventKind;
  /** Where it can happen. None of the three = anywhere. */
  readonly halls?: readonly HallwayKind[];
  readonly ducts?: boolean;
  readonly rooms?: readonly string[];
  /** Template: what happens and how it can go. GM-only. */
  readonly gm: string;
  /** Template: a line the GM can post to the players as-is. */
  readonly players?: string;
  /** The players' line is for one Troubleshooter (`{my_name}`), privately. */
  readonly private?: boolean;
  /** An NPC role met here (content role id). */
  readonly npc?: string;
  /** Legacy (D23): a vehicle for a pending objective. Same as topic "delivery". */
  readonly delivery?: boolean;
  /** What triggers can draw it (D24): computer_attention, intsec_heat, decant, aftermath, delivery, … */
  readonly topics?: readonly string[];
  /** Can turn up in an ordinary random draw. Default: yes without topics, no with. */
  readonly random?: boolean;
  /** Room features it needs (all of them); fits any room that has them. */
  readonly features?: readonly string[];
  readonly weight?: number;
}

export const topicsOf = (s: EventSpec): readonly string[] => s.topics ?? (s.delivery === true ? ["delivery"] : []);
export const isRandom = (s: EventSpec): boolean => s.random ?? topicsOf(s).length === 0;

/** Triggers that prepare an event (D24), the area whose level governs them, and when they go moot. */
export const TRIGGERS = {
  computer_attention: { area: "rulings", moot: "the team moves to another floor or the phase changes" },
  intsec_heat: { area: "pacing", moot: "their flags drop below 4, or they die" },
  decant: { area: "pacing", moot: "the next mission" },
  aftermath: { area: "pacing", moot: "a new combat starts or the phase changes" },
} as const;
export type TriggerKind = keyof typeof TRIGGERS;

export interface Trigger {
  readonly kind: TriggerKind;
  readonly characterId?: CharacterId;
  readonly subsectorId?: string;
  readonly phase: string;
  readonly run: number;
}

export interface EventPack {
  readonly id: string;
  readonly name: string;
  readonly grammar: Grammar;
  readonly events: readonly EventSpec[];
}

export type EventWhere =
  | { readonly kind: "anywhere"; readonly label: string }
  | { readonly kind: "hall"; readonly id?: string; readonly hall: HallwayKind; readonly label: string }
  | { readonly kind: "duct"; readonly id?: string; readonly label: string }
  | { readonly kind: "room"; readonly id?: string; readonly typeId: string; readonly label: string; readonly features?: readonly string[] };

export interface EventCard {
  readonly id: string;
  readonly specId: string;
  readonly title: string;
  readonly kind: EventKind;
  readonly where: EventWhere;
  readonly subsectorId?: string;
  readonly gm: string;
  readonly players?: string;
  /** The Troubleshooter it is about, if any (delivery target, or a private line's recipient). */
  readonly characterId?: CharacterId;
  readonly private: boolean;
  readonly npcRoleId?: string;
  /** Delivery: the mission objective slot this event hands over. */
  readonly objectiveSlotId?: string;
  readonly ai: boolean;
  /** Stocked: the GM has run it. */
  readonly ran?: boolean;
  /** Queued by a trigger (D24). */
  readonly trigger?: Trigger;
}

export interface EventsState {
  readonly pack?: EventPack;
  /** Percent chance a random event delivers a pending objective (D23: default 33). */
  readonly deliveryChance: number;
  /** The current on-demand proposal, and pick-from-3 options for it. */
  readonly drawn?: EventCard;
  readonly options?: readonly EventCard[];
  /** Events placed on floors, by subsector id. */
  readonly stocked: Readonly<Record<string, readonly EventCard[]>>;
  /** Events run this mission, oldest first. */
  readonly log: readonly EventCard[];
  /** Prepared by triggers; stay until run, discarded or moot (D24). */
  readonly queued: readonly EventCard[];
  readonly nextId: number;
}

export const FIRST_EVENTS: EventsState = { deliveryChance: DEFAULT_DELIVERY_CHANCE, stocked: {}, log: [], queued: [], nextId: 1 };
const MAX_LOG = 200;
const MAX_TEXT = 4000;

// --- validation -------------------------------------------------------------------------------------

export function validEventPack(p: unknown): p is EventPack {
  const x = p as Partial<EventPack>;
  if (typeof x !== "object" || x === null || typeof x.id !== "string" || typeof x.name !== "string" || x.name.length > 120) return false;
  if (!validGrammar(x.grammar) || !Array.isArray(x.events) || x.events.length === 0 || x.events.length > 5000) return false;
  const halls = Object.keys(HALLWAY_WIDTHS);
  for (const e of x.events as unknown[]) {
    const y = e as Partial<EventSpec>;
    if (typeof y.id !== "string" || typeof y.title !== "string" || y.title.length > 120 || !EVENT_KINDS.includes(y.kind as EventKind)) return false;
    if (typeof y.gm !== "string" || y.gm.length > MAX_TEXT || (y.players !== undefined && (typeof y.players !== "string" || y.players.length > MAX_TEXT))) return false;
    if (y.halls !== undefined && (!Array.isArray(y.halls) || !y.halls.every((h) => halls.includes(h)))) return false;
    if (y.rooms !== undefined && (!Array.isArray(y.rooms) || !y.rooms.every((r) => typeof r === "string"))) return false;
    if (y.weight !== undefined && (typeof y.weight !== "number" || !(y.weight >= 0) || y.weight > 1000)) return false;
    const words = (v: unknown) => v === undefined || (Array.isArray(v) && v.length <= 20 && v.every((t) => typeof t === "string" && /^[a-z_]{1,40}$/.test(t)));
    if (!words(y.topics) || !words(y.features) || (y.random !== undefined && typeof y.random !== "boolean")) return false;
  }
  return true;
}

// --- where ------------------------------------------------------------------------------------------

export type WhereRequest =
  | { readonly at: "floor" | "anywhere" | "duct" }
  | { readonly at: "hall"; readonly id?: string }
  | { readonly at: "room"; readonly id?: string };

const currentSub = (sector: Sector | undefined): Subsector | undefined => sector?.subsectors.find((s) => s.id === sector.current);

function hallLabel(floor: Floor, hallId: string): { hall: HallwayKind; label: string } | undefined {
  const h = floor.hallways.find((x) => x.id === hallId);
  if (!h) return undefined;
  const name = (id: string) => floor.rooms.find((r) => r.id === id)?.name;
  const a = name(h.from);
  const b = name(h.to);
  const between = a !== undefined && b !== undefined ? ` between the ${a} and the ${b}` : "";
  return { hall: h.kind, label: `the ${h.kind === "concourse" ? "concourse" : `${h.kind} hallway`}${between}` };
}

function roomWhere(sector: Sector | undefined, r: Room): EventWhere {
  const features = sector?.roomTypes[r.typeId]?.features;
  return { kind: "room", id: r.id, typeId: r.typeId, label: `the ${r.name}`, ...(features && features.length > 0 && { features }) };
}

/** Resolve a where request against the team's floor; random picks use the RNG. */
export function resolveWhere(rng: RngCursor, sector: Sector | undefined, req: WhereRequest): EventWhere | string {
  const floor = currentSub(sector)?.floor;
  const halls = floor?.hallways.filter((h) => !h.secret) ?? [];
  const rooms = floor?.rooms.filter((r) => !r.secret) ?? [];
  const pickHall = (): EventWhere => {
    const h = halls.length > 0 ? halls[rng.int(0, halls.length - 1)] : undefined;
    if (!floor || !h) return { kind: "hall", hall: "standard", label: "a hallway" };
    return { kind: "hall", id: h.id, ...(hallLabel(floor, h.id) ?? { hall: h.kind, label: "a hallway" }) };
  };
  const pickRoom = (): EventWhere => {
    const r = rooms.length > 0 ? rooms[rng.int(0, rooms.length - 1)] : undefined;
    return r ? roomWhere(sector, r) : { kind: "anywhere", label: "somewhere nearby" };
  };
  switch (req.at) {
    case "anywhere":
      return { kind: "anywhere", label: "somewhere nearby" };
    case "duct":
      return { kind: "duct", label: "the air ducts" };
    case "floor":
      // Half of all events happen in hallways (D22).
      if (halls.length > 0 && (rooms.length === 0 || rng.int(0, 1) === 0)) return pickHall();
      return rooms.length > 0 ? pickRoom() : pickHall();
    case "hall": {
      if (req.id === undefined) return pickHall();
      const l = floor ? hallLabel(floor, req.id) : undefined;
      return l ? { kind: "hall", id: req.id, ...l } : `no hallway ${req.id} on this floor`;
    }
    case "room": {
      if (req.id === undefined) return pickRoom();
      const r = floor?.rooms.find((x) => x.id === req.id);
      return r ? roomWhere(sector, r) : `no room ${req.id} on this floor`;
    }
  }
}

const anywhere = (s: EventSpec) => s.halls === undefined && s.rooms === undefined && s.ducts !== true && s.features === undefined;

export function fits(spec: EventSpec, where: EventWhere): boolean {
  if (anywhere(spec)) return true;
  if (where.kind === "hall") return spec.halls?.includes(where.hall) === true;
  if (where.kind === "duct") return spec.ducts === true;
  if (where.kind === "room") {
    if (spec.rooms?.includes(where.typeId) === true) return true;
    const need = spec.features;
    return need !== undefined && need.length > 0 && need.every((f) => where.features?.includes(f) === true);
  }
  return false;
}

// --- drawing ----------------------------------------------------------------------------------------

export interface DrawContext {
  readonly state: GameState;
  readonly pack: EventPack;
  readonly where: EventWhere;
  readonly subsectorId?: string;
  readonly kinds?: readonly EventKind[];
  /** Force a delivery event for this objective slot. */
  readonly objectiveSlotId?: string;
  /** Allow a random delivery (on-demand draws; not stocking). */
  readonly mayDeliver: boolean;
  /** Make the event about this Troubleshooter (`{my_name}`). */
  readonly aboutId?: CharacterId;
  /** Draw only events with this topic (a trigger, or a "Suggest" for one). */
  readonly topic?: string;
}

/** Undelivered "found in play" objectives of an issued mission. */
export function pendingObjectives(state: GameState) {
  const m = state.mission;
  if (!m?.issued) return [];
  return m.slots.filter((s) => s.kind === "objective" && s.delivery === "later" && s.delivered !== true && s.value !== "");
}

function weighted<T>(rng: RngCursor, items: readonly T[], weight: (t: T) => number): T | undefined {
  const total = items.reduce((n, t) => n + Math.max(0, weight(t)), 0);
  if (total <= 0) return items[rng.int(0, Math.max(0, items.length - 1))];
  let roll = (rng.int(0, 999_999) / 1_000_000) * total;
  for (const t of items) {
    roll -= Math.max(0, weight(t));
    if (roll < 0) return t;
  }
  return items[items.length - 1];
}

function placeName(state: GameState, typeId: string): string {
  const sector = state.sector;
  const label = sector?.roomTypes[typeId]?.name ?? state.mission?.roomNames[typeId] ?? typeId;
  const sub = currentSub(sector);
  if (sub?.floor?.rooms.some((r) => r.typeId === typeId && !r.secret)) return `the ${label}`;
  const elsewhere = sector?.subsectors.find((s) => s.floor?.rooms.some((r) => r.typeId === typeId && !r.secret) ?? s.roomTypeIds.includes(typeId));
  return elsewhere ? `the ${label} in ${elsewhere.name}` : `the nearest ${label}`;
}

export function drawEvent(rng: RngCursor, ctx: DrawContext, id: string, excludeSpec?: string): EventCard | string {
  const { state, pack, where } = ctx;
  const pending = pendingObjectives(state);
  let objective = ctx.objectiveSlotId !== undefined ? pending.find((s) => s.id === ctx.objectiveSlotId) : undefined;
  if (ctx.objectiveSlotId !== undefined && !objective) return `no pending objective ${ctx.objectiveSlotId}`;
  const kinds = ctx.kinds && ctx.kinds.length > 0 ? ctx.kinds : EVENT_KINDS;
  // A trigger's topic, or a forced delivery, takes any kind; a random draw respects the GM's filter.
  const kindOk = (s: EventSpec) => ctx.objectiveSlotId !== undefined || ctx.topic !== undefined || kinds.includes(s.kind);
  const withTopic = (topic: string) => {
    const all = pack.events.filter((s) => topicsOf(s).includes(topic) && kindOk(s));
    const here = all.filter((s) => fits(s, where));
    return here.length > 0 ? here : all.filter((s) => anywhere(s)).length > 0 ? all.filter((s) => anywhere(s)) : all;
  };
  if (!objective && ctx.topic === undefined && ctx.mayDeliver && pending.length > 0 && withTopic("delivery").length > 0 && rng.int(1, 100) <= state.events.deliveryChance) {
    objective = pending[rng.int(0, pending.length - 1)];
  }
  const topic = objective ? "delivery" : ctx.topic;
  let spec: EventSpec | undefined;
  if (topic !== undefined) {
    const pool = withTopic(topic);
    const fresh = pool.filter((s) => s.id !== excludeSpec);
    spec = weighted(rng, fresh.length > 0 ? fresh : pool, (s) => s.weight ?? 1);
    if (!spec) return `the event pack has no ${topic} events`;
  } else {
    const pool = pack.events.filter((s) => isRandom(s) && kinds.includes(s.kind) && fits(s, where));
    const fresh = pool.filter((s) => s.id !== excludeSpec);
    const from = fresh.length > 0 ? fresh : pool;
    const present = EVENT_KINDS.filter((k) => from.some((s) => s.kind === k));
    const kind = weighted(rng, present, (k) => EVENT_KIND_WEIGHTS[k]);
    spec = weighted(rng, from.filter((s) => s.kind === kind), (s) => s.weight ?? 1);
    if (!spec) return "no event in the pack fits here";
  }
  // Who it's about: the objective's owner, else a random Troubleshooter with a player.
  const owned = Object.values(state.characters).filter((c) => c.owner !== undefined);
  const forced = ctx.aboutId !== undefined ? state.characters[ctx.aboutId] : undefined;
  const about = objective?.characterId !== undefined ? state.characters[objective.characterId] : (forced ?? owned[rng.int(0, Math.max(0, owned.length - 1))]);
  const names = Object.values(state.characters).map((c) => c.name.split("-")[0] ?? c.name);
  const citizen = `${names[rng.int(0, Math.max(0, names.length - 1))] ?? "Pat"}-R-${state.sector?.code ?? "ABC"}-${String(rng.int(1, 6))}`;
  const inputs: Record<string, string> = {
    here: where.label,
    citizen,
    sector_name: state.sector?.code ?? "this sector",
    ...(about !== undefined && { my_name: about.name }),
    ...(objective !== undefined && { objective: objective.value }),
  };
  const ex = new Expander(pack.grammar, rng, inputs, {
    resolve: (name) => {
      if (name === "place") return where.label;
      if (name.startsWith("place_")) return placeName(state, name.slice("place_".length));
      return undefined;
    },
  });
  const trace: ExpandTrace = { memoKeys: new Set(), ai: false };
  const gm = ex.expand(spec.gm, trace).trim();
  const players = spec.players !== undefined ? ex.expand(spec.players, trace).trim() : undefined;
  const secretObjective = objective?.visibility === "secret";
  const isPrivate = (spec.private === true || secretObjective) && about !== undefined;
  return {
    id,
    specId: spec.id,
    title: spec.title,
    kind: spec.kind,
    where,
    ...(ctx.subsectorId !== undefined && { subsectorId: ctx.subsectorId }),
    gm,
    ...(players !== undefined && players !== "" && { players }),
    ...(about !== undefined && (isPrivate || objective !== undefined || forced !== undefined) && { characterId: about.id }),
    private: isPrivate,
    ...(spec.npc !== undefined && { npcRoleId: spec.npc }),
    ...(objective !== undefined && { objectiveSlotId: objective.id }),
    ai: trace.ai,
  };
}

/** Stock a floor: about one event per three hallways and one per four rooms (D23). Keeps `keep`. */
export function stockFloor(rng: RngCursor, state: GameState, pack: EventPack, sub: Subsector, keep: readonly EventCard[], nextId: number): { events: EventCard[]; nextId: number } {
  const floor = sub.floor;
  const events: EventCard[] = [...keep];
  let n = nextId;
  if (!floor) return { events, nextId: n };
  const taken = new Set(keep.flatMap((e) => (e.where.kind === "room" || e.where.kind === "hall" ? [e.where.id] : [])));
  const place = (where: EventWhere) => {
    const card = drawEvent(rng, { state, pack, where, subsectorId: sub.id, mayDeliver: false }, `e${String(n)}`);
    if (typeof card === "string") return;
    events.push(card);
    n++;
  };
  for (const h of floor.hallways.filter((x) => !x.secret && !taken.has(x.id))) {
    if (rng.int(1, STOCK_HALLS_PER_EVENT) !== 1) continue;
    const l = hallLabel(floor, h.id);
    if (l) place({ kind: "hall", id: h.id, ...l });
  }
  for (const r of floor.rooms.filter((x) => !x.secret && !taken.has(x.id))) {
    if (rng.int(1, STOCK_ROOMS_PER_EVENT) !== 1) continue;
    place(roomWhere(state.sector, r));
  }
  return { events, nextId: n };
}

/**
 * After a floor appears or changes: stock floors without events (when the Pacing area is
 * at Lead, D24, and a pack is loaded); on a re-roll, keep the events of locked rooms.
 */
export function restock(state: GameState, change: "generated" | "moved" | "rerolled", subId?: string): GameState {
  const ev = state.events;
  const pack = ev.pack;
  const sector = state.sector;
  if (!pack || !sector || assistLevels(state).pacing !== "lead") return state;
  const rng = new RngCursor(state.rng);
  let stocked = { ...ev.stocked };
  let nextId = ev.nextId;
  const targets = change === "rerolled" && subId !== undefined ? sector.subsectors.filter((s) => s.id === subId) : sector.subsectors.filter((s) => s.floor && stocked[s.id] === undefined);
  for (const sub of targets) {
    const lockedRooms = new Set(sub.floor?.rooms.filter((r) => r.locked === true).map((r) => r.id));
    const keep = change === "rerolled" ? (stocked[sub.id] ?? []).filter((e) => e.where.kind === "room" && e.where.id !== undefined && lockedRooms.has(e.where.id)) : [];
    const r = stockFloor(rng, state, pack, sub, keep, nextId);
    stocked = { ...stocked, [sub.id]: r.events };
    nextId = r.nextId;
  }
  return { ...state, rng: rng.state, events: { ...ev, stocked, nextId } };
}

// --- actions ----------------------------------------------------------------------------------------

type EventAction = Extract<
  Action,
  { type: "setEventPack" | "setEventOptions" | "writeEvent" | "drawEvent" | "rerollEvent" | "offerEvents" | "pickEvent" | "editEvent" | "runEvent" | "discardEvent" | "stockFloor" }
>;

export function findEvent(ev: EventsState, id: string): EventCard | undefined {
  if (ev.drawn?.id === id) return ev.drawn;
  const q = ev.queued.find((e) => e.id === id);
  if (q) return q;
  for (const list of Object.values(ev.stocked)) {
    const e = list.find((x) => x.id === id);
    if (e) return e;
  }
  return undefined;
}

function replace(ev: EventsState, card: EventCard): EventsState {
  if (ev.drawn?.id === card.id) return { ...ev, drawn: card };
  if (ev.queued.some((e) => e.id === card.id)) return { ...ev, queued: ev.queued.map((e) => (e.id === card.id ? card : e)) };
  const stocked = Object.fromEntries(Object.entries(ev.stocked).map(([k, list]) => [k, list.map((e) => (e.id === card.id ? card : e))]));
  return { ...ev, stocked };
}

export function applyEventAction(state: GameState, action: EventAction): { state: GameState; content: readonly ContentEventBody[] } | string {
  if (action.by.kind !== "gm") return "only the GM runs events";
  const ev = state.events;
  const gm = { kind: "gm" } as const;
  const updated = (s: GameState, change: string) => ({ state: s, content: [{ type: "eventsUpdated" as const, by: action.by, audience: gm, change }] });
  const withEvents = (e: EventsState, rng?: RngCursor) => ({ ...state, ...(rng && { rng: rng.state }), events: e });
  if (action.type === "setEventPack") {
    if (!validEventPack(action.pack)) return "invalid event pack";
    return updated(withEvents({ ...ev, pack: action.pack }), "pack");
  }
  if (action.type === "setEventOptions") {
    const c = action.deliveryChance;
    if (c !== undefined && (!Number.isInteger(c) || c < 0 || c > 100)) return "delivery chance is a percentage";
    return updated(withEvents({ ...ev, ...(c !== undefined && { deliveryChance: c }) }), "options");
  }
  if (action.type === "writeEvent") {
    // A hand-written event (D24): placed on the team's floor (a map marker), or unplaced, to run whenever.
    for (const t of [action.title, action.gm, action.players ?? ""]) if (typeof t !== "string" || t.length > MAX_TEXT) return "text too long";
    if (action.title.trim() === "" || action.gm.trim() === "") return "an event needs a title and what happens";
    if (!EVENT_KINDS.includes(action.kind)) return "unknown event kind";
    if (action.characterId !== undefined && !state.characters[action.characterId]) return `no character ${action.characterId}`;
    if (action.private === true && action.characterId === undefined) return "a private event needs its Troubleshooter";
    const here = currentSub(state.sector);
    let where: EventWhere = { kind: "anywhere", label: "somewhere nearby" };
    if (action.where) {
      if (!here?.floor) return "the team's floor isn't generated";
      const w = resolveWhere(new RngCursor(state.rng), state.sector, action.where);
      if (typeof w === "string") return w;
      if (w.kind !== action.where.at || ("id" in w && w.id !== action.where.id)) return `no ${action.where.at} ${action.where.id} on this floor`;
      where = w;
    }
    const card: EventCard = {
      id: `e${String(ev.nextId)}`,
      specId: "hand",
      title: action.title.trim(),
      kind: action.kind,
      where,
      ...(action.where && here && { subsectorId: here.id }),
      gm: action.gm.trim(),
      ...(action.players !== undefined && action.players.trim() !== "" && { players: action.players.trim() }),
      ...(action.characterId !== undefined && { characterId: action.characterId }),
      private: action.private === true,
      ai: false,
    };
    const next: EventsState =
      action.where && here
        ? { ...ev, stocked: { ...ev.stocked, [here.id]: [...(ev.stocked[here.id] ?? []), card] }, nextId: ev.nextId + 1 }
        : { ...ev, queued: [...ev.queued, card], nextId: ev.nextId + 1 };
    return updated(withEvents(next), "written");
  }
  // Editing, running and discarding work without a pack (hand-written events, D24).
  const needsPack = action.type !== "editEvent" && action.type !== "runEvent" && action.type !== "discardEvent";
  if (!ev.pack && needsPack) return "load an event pack first";
  const pack: EventPack = ev.pack ?? { id: "", name: "", grammar: {}, events: [] };
  const sub = currentSub(state.sector);
  switch (action.type) {
    case "drawEvent": {
      const rng = new RngCursor(state.rng);
      const where = resolveWhere(rng, state.sector, action.where);
      if (typeof where === "string") return where;
      if (action.characterId !== undefined && !state.characters[action.characterId]) return `no character ${action.characterId}`;
      if (action.kinds !== undefined && !action.kinds.every((k) => EVENT_KINDS.includes(k))) return "unknown event kind";
      const card = drawEvent(
        rng,
        {
          state,
          pack,
          where,
          ...(sub && { subsectorId: sub.id }),
          ...(action.kinds && { kinds: action.kinds }),
          ...(action.objectiveSlotId !== undefined && { objectiveSlotId: action.objectiveSlotId }),
          ...(action.characterId !== undefined && { aboutId: action.characterId }),
          ...(action.topic !== undefined && { topic: action.topic }),
          mayDeliver: action.characterId === undefined && action.topic === undefined,
        },
        `e${String(ev.nextId)}`,
      );
      if (typeof card === "string") return card;
      const { options: _o, ...rest } = ev;
      void _o;
      return updated(withEvents({ ...rest, drawn: card, nextId: ev.nextId + 1 }, rng), "drawn");
    }
    case "rerollEvent":
    case "offerEvents": {
      const card = findEvent(ev, action.eventId);
      if (!card) return `no event ${action.eventId}`;
      if (card.ran === true) return "already run";
      const rng = new RngCursor(state.rng);
      const ctx: DrawContext = {
        state,
        pack,
        where: card.where,
        ...(card.subsectorId !== undefined && { subsectorId: card.subsectorId }),
        ...(card.objectiveSlotId !== undefined && { objectiveSlotId: card.objectiveSlotId }),
        ...(card.trigger !== undefined && { topic: card.trigger.kind }),
        ...(card.trigger?.characterId !== undefined && { aboutId: card.trigger.characterId }),
        mayDeliver: false,
      };
      if (action.type === "rerollEvent") {
        const next = drawEvent(rng, ctx, card.id, card.specId);
        if (typeof next === "string") return next;
        return updated(withEvents(replace(ev, card.trigger ? { ...next, trigger: card.trigger } : next), rng), "rerolled");
      }
      if (ev.drawn?.id !== card.id) return "pick from 3 is for the drawn event";
      const options: EventCard[] = [];
      for (let i = 0; i < 12 && options.length < 3; i++) {
        const o = drawEvent(rng, ctx, card.id, card.specId);
        if (typeof o !== "string" && !options.some((x) => x.specId === o.specId)) options.push(o);
      }
      return updated(withEvents({ ...ev, options }, rng), "offered");
    }
    case "pickEvent": {
      const o = ev.options?.[action.index];
      if (!o) return "no such option";
      const { options: _o, ...rest } = ev;
      void _o;
      return updated(withEvents({ ...rest, drawn: o }), "picked");
    }
    case "editEvent": {
      const card = findEvent(ev, action.eventId);
      if (!card) return `no event ${action.eventId}`;
      for (const t of [action.gm, action.players]) if (t !== undefined && (typeof t !== "string" || t.length > MAX_TEXT)) return "text too long";
      if (action.characterId !== undefined && action.characterId !== null && !state.characters[action.characterId]) return `no character ${action.characterId}`;
      const { players: _p, characterId: _c, ...base } = card;
      void [_p, _c];
      const players = action.players ?? card.players;
      const characterId = action.characterId === null ? undefined : (action.characterId ?? card.characterId);
      const next: EventCard = {
        ...base,
        ...(action.gm !== undefined && { gm: action.gm }),
        ...(players !== undefined && players !== "" && { players }),
        ...(characterId !== undefined && { characterId }),
        private: characterId !== undefined && (action.private ?? card.private),
      };
      return updated(withEvents(replace(ev, next)), "edited");
    }
    case "discardEvent": {
      if (ev.drawn?.id === action.eventId) {
        const { drawn: _d, options: _o, ...rest } = ev;
        void [_d, _o];
        return updated(withEvents(rest), "discarded");
      }
      const stocked = Object.fromEntries(Object.entries(ev.stocked).map(([k, l]) => [k, l.filter((e) => e.id !== action.eventId)]));
      return updated(withEvents({ ...ev, stocked, queued: ev.queued.filter((e) => e.id !== action.eventId) }), "discarded");
    }
    case "runEvent": {
      const card = findEvent(ev, action.eventId);
      if (!card) return `no event ${action.eventId}`;
      if (card.ran === true) return "already run";
      const content: ContentEventBody[] = [{ type: "eventsUpdated", by: action.by, audience: gm, change: "ran" }];
      if (card.players !== undefined && card.players !== "") {
        const owner = card.characterId !== undefined ? state.characters[card.characterId]?.owner : undefined;
        // Private to a GM-controlled Troubleshooter: the GM already knows; nothing is posted.
        if (!(card.private && owner === undefined)) content.push({
          type: "eventRan",
          by: action.by,
          audience: card.private && owner !== undefined ? { kind: "players", playerIds: [owner] } : { kind: "all" },
          title: card.title,
          text: card.players,
          ...(card.private && card.characterId !== undefined && { characterId: card.characterId }),
        });
      }
      let next: EventsState;
      if (ev.queued.some((e) => e.id === card.id)) next = { ...ev, queued: ev.queued.filter((e) => e.id !== card.id) };
      else if (ev.drawn?.id === card.id) {
        const { drawn: _d, options: _o, ...rest } = ev;
        void [_d, _o];
        next = rest;
      } else next = replace(ev, { ...card, ran: true });
      next = { ...next, log: [...next.log, card].slice(-MAX_LOG) };
      return { state: withEvents(next), content };
    }
    case "stockFloor": {
      if (!sub?.floor) return "no floor to stock: generate a sector first";
      const rng = new RngCursor(state.rng);
      const lockedRooms = new Set(sub.floor.rooms.filter((r) => r.locked === true).map((r) => r.id));
      const keep = (ev.stocked[sub.id] ?? []).filter((e) => e.where.kind === "room" && e.where.id !== undefined && lockedRooms.has(e.where.id) && e.ran !== true);
      const r = stockFloor(rng, state, pack, sub, keep, ev.nextId);
      return updated(withEvents({ ...ev, stocked: { ...ev.stocked, [sub.id]: r.events }, nextId: r.nextId }, rng), "stocked");
    }
  }
}

// --- triggers (D24) -----------------------------------------------------------------------------------

const MAX_QUEUE = 20;

/** Triggers fired by an action: what changed between before and after. */
export function firedTriggers(before: GameState, after: GameState, action: Action): { kind: TriggerKind; characterId?: CharacterId }[] {
  const out: { kind: TriggerKind; characterId?: CharacterId }[] = [];
  for (const r of after.rolls) {
    const prev = before.rolls.find((x) => x.id === r.id);
    if (r.dice?.computerAttention === true && prev?.dice === undefined) out.push({ kind: "computer_attention", characterId: r.characterId });
  }
  for (const c of Object.values(after.characters)) {
    const b = before.characters[c.id];
    if (!b) continue;
    if (b.treasonStars <= 3 && c.treasonStars >= 4) out.push({ kind: "intsec_heat", characterId: c.id });
    if (c.cloneNumber > b.cloneNumber && after.run.number === before.run.number) out.push({ kind: "decant", characterId: c.id });
  }
  if (before.combat && !after.combat && action.type === "endCombat") out.push({ kind: "aftermath" });
  return out;
}

/** Prepare an event for each trigger whose area is at Lead or Help (D24); at Quiet the GM asks. */
export function fireTriggers(before: GameState, after: GameState, action: Action): GameState {
  const pack = after.events.pack;
  if (!pack) return after;
  const fired = firedTriggers(before, after, action);
  if (fired.length === 0) return after;
  const levels = assistLevels(after);
  const rng = new RngCursor(after.rng);
  let ev = after.events;
  const sub = currentSub(after.sector);
  for (const f of fired) {
    if (levels[TRIGGERS[f.kind].area] === "quiet") continue;
    if (ev.queued.some((q) => q.trigger?.kind === f.kind && q.trigger.characterId === f.characterId)) continue;
    const where = resolveWhere(rng, after.sector, { at: "floor" });
    if (typeof where === "string") continue;
    const card = drawEvent(
      rng,
      { state: after, pack, where, ...(sub && { subsectorId: sub.id }), topic: f.kind, ...(f.characterId !== undefined && { aboutId: f.characterId }), mayDeliver: false },
      `e${String(ev.nextId)}`,
    );
    if (typeof card === "string") continue;
    const trigger: Trigger = { kind: f.kind, ...(f.characterId !== undefined && { characterId: f.characterId }), ...(sub && { subsectorId: sub.id }), phase: after.run.phase, run: after.run.number };
    ev = { ...ev, queued: [...ev.queued, { ...card, trigger }].slice(-MAX_QUEUE), nextId: ev.nextId + 1 };
  }
  return ev === after.events ? after : { ...after, rng: rng.state, events: ev };
}

/** Whether a queued event no longer makes sense (its trigger's moot point). */
export function isMoot(state: GameState, card: EventCard): boolean {
  const t = card.trigger;
  if (!t) return false;
  if (t.run !== state.run.number) return true;
  const c = t.characterId !== undefined ? state.characters[t.characterId] : undefined;
  if (t.characterId !== undefined && !c) return true;
  switch (t.kind) {
    case "computer_attention":
      return state.sector?.current !== t.subsectorId || state.run.phase !== t.phase;
    case "intsec_heat":
      return c !== undefined && (c.treasonStars < 4 || c.wounds.dead);
    case "decant":
      return false;
    case "aftermath":
      return state.combat !== undefined || state.run.phase !== t.phase;
  }
}

export function pruneQueue(state: GameState): GameState {
  const queued = state.events.queued.filter((c) => !isMoot(state, c));
  return queued.length === state.events.queued.length ? state : { ...state, events: { ...state.events, queued } };
}

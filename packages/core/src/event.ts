import type { CharacterId } from "./character.js";
import { Expander, validGrammar, type ExpandTrace, type Grammar } from "./grammar.js";
import { HALLWAY_WIDTHS, type Floor, type HallwayKind, type Sector, type Subsector } from "./map.js";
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
  /** A vehicle for a pending objective; drawn only for delivery. */
  readonly delivery?: boolean;
  readonly weight?: number;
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
  | { readonly kind: "room"; readonly id?: string; readonly typeId: string; readonly label: string };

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
  readonly nextId: number;
}

export const FIRST_EVENTS: EventsState = { deliveryChance: DEFAULT_DELIVERY_CHANCE, stocked: {}, log: [], nextId: 1 };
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
    return r ? { kind: "room", id: r.id, typeId: r.typeId, label: `the ${r.name}` } : { kind: "anywhere", label: "somewhere nearby" };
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
      return r ? { kind: "room", id: r.id, typeId: r.typeId, label: `the ${r.name}` } : `no room ${req.id} on this floor`;
    }
  }
}

const anywhere = (s: EventSpec) => s.halls === undefined && s.rooms === undefined && s.ducts !== true;

export function fits(spec: EventSpec, where: EventWhere): boolean {
  if (anywhere(spec)) return true;
  if (where.kind === "hall") return spec.halls?.includes(where.hall) === true;
  if (where.kind === "duct") return spec.ducts === true;
  if (where.kind === "room") return spec.rooms?.includes(where.typeId) === true;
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
  // A forced delivery takes any delivery event; a random one respects the GM's kind filter.
  const kindOk = (s: EventSpec) => ctx.objectiveSlotId !== undefined || !ctx.kinds || ctx.kinds.length === 0 || ctx.kinds.includes(s.kind);
  const deliveries = pack.events.filter((s) => s.delivery === true && kindOk(s) && fits(s, where));
  const deliveriesAnywhere = deliveries.length > 0 ? deliveries : pack.events.filter((s) => s.delivery === true && kindOk(s) && anywhere(s));
  if (!objective && ctx.mayDeliver && pending.length > 0 && deliveriesAnywhere.length > 0 && rng.int(1, 100) <= state.events.deliveryChance) {
    objective = pending[rng.int(0, pending.length - 1)];
  }
  let spec: EventSpec | undefined;
  if (objective) {
    const pool = deliveriesAnywhere.filter((s) => s.id !== excludeSpec);
    spec = weighted(rng, pool.length > 0 ? pool : deliveriesAnywhere, (s) => s.weight ?? 1);
    if (!spec) return "the event pack has no delivery events";
  } else {
    const kinds = ctx.kinds && ctx.kinds.length > 0 ? ctx.kinds : EVENT_KINDS;
    const pool = pack.events.filter((s) => s.delivery !== true && kinds.includes(s.kind) && fits(s, where));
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
    place({ kind: "room", id: r.id, typeId: r.typeId, label: `the ${r.name}` });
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
  { type: "setEventPack" | "setEventOptions" | "drawEvent" | "rerollEvent" | "offerEvents" | "pickEvent" | "editEvent" | "runEvent" | "discardEvent" | "stockFloor" }
>;

export function findEvent(ev: EventsState, id: string): EventCard | undefined {
  if (ev.drawn?.id === id) return ev.drawn;
  for (const list of Object.values(ev.stocked)) {
    const e = list.find((x) => x.id === id);
    if (e) return e;
  }
  return undefined;
}

function replace(ev: EventsState, card: EventCard): EventsState {
  if (ev.drawn?.id === card.id) return { ...ev, drawn: card };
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
  const pack = ev.pack;
  if (!pack) return "load an event pack first";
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
          mayDeliver: action.characterId === undefined,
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
        mayDeliver: false,
      };
      if (action.type === "rerollEvent") {
        const next = drawEvent(rng, ctx, card.id, card.specId);
        if (typeof next === "string") return next;
        return updated(withEvents(replace(ev, next), rng), "rerolled");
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
      return updated(withEvents({ ...ev, stocked }), "discarded");
    }
    case "runEvent": {
      const card = findEvent(ev, action.eventId);
      if (!card) return `no event ${action.eventId}`;
      if (card.ran === true) return "already run";
      const content: ContentEventBody[] = [{ type: "eventsUpdated", by: action.by, audience: gm, change: "ran" }];
      if (card.players !== undefined && card.players !== "") {
        const owner = card.characterId !== undefined ? state.characters[card.characterId]?.owner : undefined;
        if (card.private && owner === undefined) return "the event is private, but its Troubleshooter has no player";
        content.push({
          type: "eventRan",
          by: action.by,
          audience: card.private && owner !== undefined ? { kind: "players", playerIds: [owner] } : { kind: "all" },
          title: card.title,
          text: card.players,
          ...(card.private && card.characterId !== undefined && { characterId: card.characterId }),
        });
      }
      let next: EventsState;
      if (ev.drawn?.id === card.id) {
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

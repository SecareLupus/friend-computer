import { CLEARANCES, CLEARANCE_LETTERS, type Clearance } from "./character.js";
import { RngCursor } from "./rng.js";
import type { GameState } from "./state.js";
import type { Action, ContentEventBody } from "./types.js";

/**
 * NPCs (pp. 48–53). Nobodies get a quirk, a look and a plan; Somebodies also get a quote,
 * service group, secret society, mutant power and gear. NPCs have no numeric stats (p48: the
 * GM does not roll); in combat only their clearance matters (initiative). Drawn for a room,
 * an NPC's role fits the room's type. GM-only; drawn from the game RNG.
 */

export interface NpcRole {
  readonly id: string;
  readonly name: string;
  readonly clearance: Clearance;
  /** Service group abbreviation, as in the room table. */
  readonly group?: string;
  readonly bot?: boolean;
  /** Room types where this role is found; none means anywhere. */
  readonly rooms?: readonly string[];
}

export interface NpcTables {
  readonly roles: readonly NpcRole[];
  readonly quirks: readonly string[];
  readonly looks: readonly string[];
  readonly plans: readonly string[];
  readonly quotes: readonly string[];
  readonly societies: readonly string[];
  readonly powers: readonly string[];
  /** Gear by service group abbreviation; "" for no group. */
  readonly kits: Readonly<Record<string, readonly string[]>>;
  readonly names: readonly string[];
  /** Bots' own lists (M3.6); without them bots draw from the citizen lists. */
  readonly bots?: BotTables;
}

/** Bots (pp. 67–68): no clearance, no society, no mutant power; a recycled brain, and asimov algorithms. */
export interface BotTables {
  readonly quirks: readonly string[];
  readonly looks: readonly string[];
  readonly plans: readonly string[];
  readonly quotes: readonly string[];
  /** Earlier bodies a bot brain may have had (p67: every brain was in at least three bots). */
  readonly models: readonly string[];
  /** How well its asimov algorithms hold up (p67). */
  readonly asimov: readonly string[];
  /** Gear or armament by role id; "" for any bot. */
  readonly kits: Readonly<Record<string, readonly string[]>>;
}

export const NPC_FIELDS = ["role", "quirk", "look", "plan", "quote", "society", "power", "gear", "pastLives", "asimov"] as const;
export type NpcField = (typeof NPC_FIELDS)[number];

export interface Npc {
  readonly id: string;
  readonly kind: "somebody" | "nobody";
  /** A clone name for citizens, a designation for bots, the role for unnamed Nobodies. */
  readonly name: string;
  readonly role: string;
  readonly roleId: string;
  readonly clearance: Clearance;
  readonly group?: string;
  readonly bot: boolean;
  readonly roomTypeId?: string;
  readonly quirk: string;
  readonly look: string;
  readonly plan: string;
  readonly quote?: string;
  readonly society?: string;
  readonly power?: string;
  readonly gear?: readonly string[];
  /** Bot Somebodies: the brain's three earlier bodies, oldest first (M3.6). */
  readonly pastLives?: readonly string[];
  /** Bot Somebodies: the state of their asimov algorithms (M3.6). */
  readonly asimov?: string;
  readonly notes?: string;
}

export const MAX_NPCS = 200;
const MAX_TEXT = 500;

const isList = (v: unknown, max = 2000) => Array.isArray(v) && v.length > 0 && v.length <= max && v.every((s) => typeof s === "string" && s.length > 0 && s.length <= MAX_TEXT);

export function validNpcTables(t: unknown): t is NpcTables {
  const x = t as Partial<NpcTables>;
  if (typeof x !== "object" || x === null) return false;
  if (!Array.isArray(x.roles) || x.roles.length === 0 || x.roles.length > 500) return false;
  for (const r of x.roles as unknown[]) {
    const y = r as Partial<NpcRole>;
    if (typeof y.id !== "string" || typeof y.name !== "string" || y.name.length > 80 || !CLEARANCES.includes(y.clearance as Clearance)) return false;
    if (y.rooms !== undefined && (!Array.isArray(y.rooms) || !y.rooms.every((s) => typeof s === "string"))) return false;
  }
  if (![x.quirks, x.looks, x.plans, x.quotes, x.societies, x.powers, x.names].every((l) => isList(l))) return false;
  if (x.bots !== undefined) {
    const b = x.bots as Partial<BotTables>;
    if (![b.quirks, b.looks, b.plans, b.quotes, b.models, b.asimov].every((l) => isList(l))) return false;
    if (typeof b.kits !== "object" || b.kits === null || !Object.values(b.kits).every((k) => Array.isArray(k) && k.every((s) => typeof s === "string" && s.length <= 100))) return false;
  }
  return typeof x.kits === "object" && x.kits !== null && Object.values(x.kits).every((k) => Array.isArray(k) && k.every((s) => typeof s === "string" && s.length <= 100));
}

const pick = <T>(rng: RngCursor, list: readonly T[]): T => list[rng.int(0, list.length - 1)] as T;

/** Roles for a room: those found there, else the ones found anywhere, else all. */
export function rolesFor(tables: NpcTables, roomTypeId: string | undefined): readonly NpcRole[] {
  const here = roomTypeId === undefined ? [] : tables.roles.filter((r) => r.rooms?.includes(roomTypeId));
  if (here.length > 0) return here;
  const anywhere = tables.roles.filter((r) => r.rooms === undefined);
  return anywhere.length > 0 ? anywhere : tables.roles;
}

function nameFor(rng: RngCursor, tables: NpcTables, role: NpcRole, sector: string): string {
  if (role.bot === true) return `${role.name} ${String.fromCharCode(65 + rng.int(0, 25))}-${String(rng.int(1, 99))}`;
  return `${pick(rng, tables.names)}-${CLEARANCE_LETTERS[role.clearance]}-${sector}-${String(rng.int(1, 6))}`;
}

/** The lists this NPC draws from: bots use the bot lists when there are any. */
const lists = (tables: NpcTables, bot: boolean) => (bot && tables.bots ? tables.bots : tables);

/** Three different earlier bodies. */
function pastLives(rng: RngCursor, models: readonly string[]): string[] {
  const pool = [...models];
  const out: string[] = [];
  while (out.length < 3 && pool.length > 0) out.push(pool.splice(rng.int(0, pool.length - 1), 1)[0] ?? "");
  return out;
}

function draw(rng: RngCursor, tables: NpcTables, field: NpcField, npc: Pick<Npc, "bot" | "group" | "roomTypeId" | "roleId">): Partial<Npc> {
  const l = lists(tables, npc.bot);
  switch (field) {
    case "role": {
      const role = pick(rng, rolesFor(tables, npc.roomTypeId));
      return { role: role.name, roleId: role.id, clearance: role.clearance, bot: role.bot === true, ...(role.group !== undefined && { group: role.group }) };
    }
    case "quirk":
      return { quirk: pick(rng, l.quirks) };
    case "look":
      return { look: pick(rng, l.looks) };
    case "plan":
      return { plan: pick(rng, l.plans) };
    case "quote":
      return { quote: pick(rng, l.quotes) };
    case "pastLives":
      return npc.bot && tables.bots ? { pastLives: pastLives(rng, tables.bots.models) } : {};
    case "asimov":
      return npc.bot && tables.bots ? { asimov: pick(rng, tables.bots.asimov) } : {};
    case "society":
      return npc.bot ? {} : { society: pick(rng, tables.societies) };
    case "power":
      return npc.bot ? {} : { power: pick(rng, tables.powers) };
    case "gear":
      if (npc.bot && tables.bots) return { gear: tables.bots.kits[npc.roleId] ?? tables.bots.kits[""] ?? [] };
      return { gear: tables.kits[npc.group ?? ""] ?? tables.kits[""] ?? [] };
  }
}

export function generateNpc(rng: RngCursor, tables: NpcTables, id: string, kind: Npc["kind"], sector: string, roomTypeId?: string, name?: string, roleId?: string, botOnly = false): Npc {
  const bots = tables.roles.filter((r) => r.bot === true);
  const candidates = botOnly && bots.length > 0 ? (rolesFor({ ...tables, roles: bots }, roomTypeId)) : rolesFor(tables, roomTypeId);
  const role = tables.roles.find((r) => r.id === roleId) ?? pick(rng, candidates);
  const base = { bot: role.bot === true, roleId: role.id, ...(role.group !== undefined && { group: role.group }), ...(roomTypeId !== undefined && { roomTypeId }) };
  const l = lists(tables, base.bot);
  const npc: Npc = {
    id,
    kind,
    name: name ?? (kind === "somebody" || role.bot === true ? nameFor(rng, tables, role, sector) : role.name),
    role: role.name,
    clearance: role.clearance,
    ...base,
    quirk: pick(rng, l.quirks),
    look: pick(rng, l.looks),
    plan: pick(rng, l.plans),
  };
  if (kind === "nobody") return npc;
  const more = { ...draw(rng, tables, "quote", base), ...draw(rng, tables, "society", base), ...draw(rng, tables, "power", base), ...draw(rng, tables, "gear", base) };
  return { ...npc, ...more, ...draw(rng, tables, "pastLives", base), ...draw(rng, tables, "asimov", base) };
}

// --- actions ----------------------------------------------------------------------------------------

type NpcAction = Extract<Action, { type: "generateNpc" | "rerollNpcField" | "editNpc" | "deleteNpc" | "createNpc" }>;

export function applyNpcAction(state: GameState, action: NpcAction): { state: GameState; content: readonly ContentEventBody[] } | string {
  if (action.by.kind !== "gm") return "only the GM makes NPCs";
  const gm = { kind: "gm" } as const;
  const done = (s: GameState, change: string, npcId: string) => ({ state: s, content: [{ type: "npcUpdated" as const, by: action.by, audience: gm, change, npcId }] });
  const put = (npc: Npc) => state.npcs.map((n) => (n.id === npc.id ? npc : n));
  switch (action.type) {
    case "generateNpc": {
      if (!validNpcTables(action.tables)) return "invalid NPC tables";
      if (action.kind !== "somebody" && action.kind !== "nobody") return "kind must be somebody or nobody";
      if (state.npcs.length >= MAX_NPCS) return `at most ${String(MAX_NPCS)} NPCs; delete some first`;
      if (action.name !== undefined && (typeof action.name !== "string" || action.name.trim() === "" || action.name.length > 80)) return "bad name";
      const rng = new RngCursor(state.rng);
      const id = `n${String(state.nextNpcId)}`;
      const sector = state.sector?.code ?? "ABC";
      const npc = generateNpc(rng, action.tables, id, action.kind, sector, action.roomTypeId, action.name?.trim(), action.roleId, action.bot === true);
      return done({ ...state, rng: rng.state, npcs: [...state.npcs, npc], nextNpcId: state.nextNpcId + 1 }, "generated", id);
    }
    case "rerollNpcField": {
      const npc = state.npcs.find((n) => n.id === action.npcId);
      if (!npc) return `no NPC ${action.npcId}`;
      if (!NPC_FIELDS.includes(action.field)) return "unknown field";
      if (!validNpcTables(action.tables)) return "invalid NPC tables";
      const rng = new RngCursor(state.rng);
      let patch = draw(rng, action.tables, action.field, npc);
      // A new role brings that role's gear; a Nobody's unnamed label follows the role.
      if (action.field === "role") {
        const nextNpc = { ...npc, ...patch };
        if (npc.gear !== undefined) patch = { ...patch, gear: draw(rng, action.tables, "gear", nextNpc).gear ?? [] };
        if (npc.name === npc.role) patch = { ...patch, name: nextNpc.role };
      }
      return done({ ...state, rng: rng.state, npcs: put({ ...npc, ...patch }) }, "rerolled", npc.id);
    }
    case "editNpc": {
      const npc = state.npcs.find((n) => n.id === action.npcId);
      if (!npc) return `no NPC ${action.npcId}`;
      const p = action.patch;
      const texts = ["name", "role", "quirk", "look", "plan", "quote", "society", "power", "asimov", "notes"] as const;
      for (const k of texts) if (p[k] !== undefined && (typeof p[k] !== "string" || p[k].length > MAX_TEXT)) return `${k} too long`;
      if (p.clearance !== undefined && !CLEARANCES.includes(p.clearance)) return "unknown clearance";
      if (p.gear !== undefined && (!Array.isArray(p.gear) || p.gear.length > 30 || !p.gear.every((g) => typeof g === "string" && g.length <= 100))) return "bad gear";
      if (p.pastLives !== undefined && (!Array.isArray(p.pastLives) || p.pastLives.length > 10 || !p.pastLives.every((g) => typeof g === "string" && g.length <= 100))) return "bad past lives";
      if (p.name !== undefined && p.name.trim() === "") return "an NPC needs a name";
      return done({ ...state, npcs: put({ ...npc, ...p }) }, "edited", npc.id);
    }
    case "createNpc": {
      // A blank NPC to fill in by hand, with Suggest per field (D24).
      if (action.kind !== "somebody" && action.kind !== "nobody") return "kind must be somebody or nobody";
      if (state.npcs.length >= MAX_NPCS) return `at most ${String(MAX_NPCS)} NPCs; delete some first`;
      if (typeof action.name !== "string" || action.name.trim() === "" || action.name.length > 80) return "an NPC needs a name";
      if (action.role !== undefined && (typeof action.role !== "string" || action.role.length > MAX_TEXT)) return "role too long";
      if (action.clearance !== undefined && !CLEARANCES.includes(action.clearance)) return "unknown clearance";
      const id = `n${String(state.nextNpcId)}`;
      const bot = action.bot === true;
      const npc: Npc = {
        id,
        kind: action.kind,
        name: action.name.trim(),
        role: action.role?.trim() ?? "",
        roleId: "hand",
        clearance: action.clearance ?? "red",
        bot,
        quirk: "",
        look: "",
        plan: "",
        ...(action.kind === "somebody" && { quote: "", gear: [], ...(!bot && { society: "", power: "" }) }),
      };
      return done({ ...state, npcs: [...state.npcs, npc], nextNpcId: state.nextNpcId + 1 }, "generated", id);
    }
    case "deleteNpc": {
      if (!state.npcs.some((n) => n.id === action.npcId)) return `no NPC ${action.npcId}`;
      return done({ ...state, npcs: state.npcs.filter((n) => n.id !== action.npcId) }, "deleted", action.npcId);
    }
  }
}

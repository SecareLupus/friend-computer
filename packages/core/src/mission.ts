import type { Character, CharacterId } from "./character.js";
import { Expander, referencedRules, validGrammar, type ExpandTrace, type Grammar } from "./grammar.js";
import type { Sector } from "./map.js";
import type { Beat } from "./beats.js";
import { RngCursor } from "./rng.js";
import type { GameState } from "./state.js";
import type { Action, ContentEventBody } from "./types.js";

/**
 * Missions (D10, D22). A pack (grammar + sections + objective specs) expands into a mission
 * the GM edits slot by slot (lock, re-roll, pick one of three, or type over it), then
 * issues once. Paranoia runs on objectives from every direction: public ones (from the
 * Computer, the briefing officer, the team's mission; for the team or one Troubleshooter)
 * and secret ones (society missions, secret orders, things a Troubleshooter shouldn't have
 * or know). More than anyone can satisfy; conflict follows naturally.
 */

export type SectionAudience = "players" | "gm";

export interface MissionSectionSpec {
  readonly title: string;
  /** A template, usually a single `{rule}`. */
  readonly expr: string;
  readonly audience: SectionAudience;
}

/** Facts about a character an objective rule can key on. `society`/`group` come from the console (content ids). */
export const OBJECTIVE_KEYS = ["society", "group", "duty", "power", "gear"] as const;
export type ObjectiveKey = (typeof OBJECTIVE_KEYS)[number];

export interface ObjectiveSpec {
  /** Shown to the GM and prefixed on sheets, e.g. "Secret society". */
  readonly title: string;
  readonly visibility: "public" | "secret";
  /** "team": one objective for everyone; "each": one per Troubleshooter. */
  readonly scope: "team" | "each";
  /** Rule names to try in order; `<key>` is replaced by the character's key; rules naming a missing key are skipped. */
  readonly rules: readonly string[];
  /** Skip a character who lacks any of these keys (e.g. "gear" for a treasonous-gear objective). */
  readonly requires?: readonly ObjectiveKey[];
  /** Team scope: how many. Default 1. */
  readonly count?: number;
  /**
   * "briefing" (default): handed out when the mission is issued. "later": the GM delivers it
   * during play, when a Troubleshooter takes the bait or an event brings it up.
   */
  readonly delivery?: "briefing" | "later";
  /** Rule for the bait note sent privately at issue, leading to a "later" objective (each scope). */
  readonly hook?: string;
}

export interface MissionPack {
  readonly id: string;
  readonly name: string;
  readonly grammar: Grammar;
  readonly sections: readonly MissionSectionSpec[];
  readonly objectives?: readonly ObjectiveSpec[];
  /** Shown to the GM: where the content came from. */
  readonly source?: string;
  /** Whole pack is an AI draft (our own Perfect Edition grammar). */
  readonly draft?: "ai";
}

/** A slot is a section, an objective (team-wide or one character's), or the bait note leading to one. */
export interface MissionSlot {
  readonly id: string;
  readonly kind: "section" | "objective" | "hook";
  readonly title: string;
  readonly expr: string;
  /** Sections: who sees it in the briefing. */
  readonly audience: SectionAudience;
  /** Objectives: on the public sheet or the secret side. */
  readonly visibility?: "public" | "secret";
  readonly characterId?: CharacterId;
  /** Objectives: when it is handed out, and whether it has been. */
  readonly delivery?: "briefing" | "later";
  readonly delivered?: boolean;
  /** Hooks: the objective this note leads to. */
  readonly objectiveId?: string;
  /** Per-character inputs for the template (`my_name`, `my_power`, `my_gear`). */
  readonly inputs?: Readonly<Record<string, string>>;
  readonly value: string;
  readonly locked: boolean;
  /** The pick-one-of-three candidates on offer, if any. */
  readonly options?: readonly string[];
  /** Includes AI-written choices. */
  readonly ai: boolean;
  /** Inputs and memoised values this slot drew on: kept when other slots re-roll. */
  readonly memoKeys: readonly string[];
}

export interface Mission {
  readonly packId: string;
  readonly packName: string;
  readonly excludeAi: boolean;
  readonly memo: Readonly<Record<string, string>>;
  readonly slots: readonly MissionSlot[];
  /** Room types the mission added to unvisited subsectors so its places exist. */
  readonly addedRooms: readonly { readonly typeId: string; readonly subsectorId: string }[];
  /** Room type names, for places when there is no sector. */
  readonly roomNames: Readonly<Record<string, string>>;
  readonly issued: boolean;
  /** The beat outline (M3, D24), and the index of the beat in play. */
  readonly beats?: readonly Beat[];
  readonly currentBeat?: number;
}

/** What players see once issued: the players' sections and every public objective. */
export interface MissionBriefing {
  readonly title: string;
  readonly sections: readonly { readonly title: string; readonly text: string }[];
}

export const MAX_SLOTS = 200;
export const MAX_SECTIONS = 48;
const MAX_CHARACTERS = 20;

export function validMissionPack(p: unknown): p is MissionPack {
  const x = p as Partial<MissionPack>;
  if (typeof x !== "object" || x === null) return false;
  if (typeof x.id !== "string" || !/^[A-Za-z0-9_-]{1,40}$/.test(x.id) || typeof x.name !== "string" || x.name.length === 0 || x.name.length > 100) return false;
  if (!validGrammar(x.grammar)) return false;
  if (!Array.isArray(x.sections) || x.sections.length === 0 || x.sections.length > MAX_SECTIONS) return false;
  for (const s of x.sections as unknown[]) {
    const y = s as Partial<MissionSectionSpec>;
    if (typeof y.title !== "string" || y.title.length > 100 || typeof y.expr !== "string" || y.expr.length > 2000 || (y.audience !== "players" && y.audience !== "gm")) return false;
  }
  const specs = x.objectives;
  if (specs !== undefined) {
    if (!Array.isArray(specs) || specs.length > 20) return false;
    for (const o of specs as unknown[]) {
      const y = o as Partial<ObjectiveSpec>;
      if (typeof y.title !== "string" || y.title.length > 100 || (y.visibility !== "public" && y.visibility !== "secret") || (y.scope !== "team" && y.scope !== "each")) return false;
      if (!Array.isArray(y.rules) || y.rules.length === 0 || y.rules.length > 10 || !y.rules.every((r) => typeof r === "string" && r.length <= 80)) return false;
      if (y.requires !== undefined && (!Array.isArray(y.requires) || !y.requires.every((k) => OBJECTIVE_KEYS.includes(k)))) return false;
      if (y.count !== undefined && (!Number.isInteger(y.count) || y.count < 1 || y.count > 5)) return false;
      if (y.delivery !== undefined && y.delivery !== "briefing" && y.delivery !== "later") return false;
      if (y.hook !== undefined && (typeof y.hook !== "string" || y.hook.length > 80)) return false;
    }
  }
  return (x.source === undefined || (typeof x.source === "string" && x.source.length <= 500)) && (x.draft === undefined || x.draft === "ai");
}

/** The first rule of a spec that exists for these keys, as a template; undefined if none or a required key is missing. */
export function objectiveExpr(pack: Pick<MissionPack, "grammar">, spec: ObjectiveSpec, keys: Readonly<Partial<Record<ObjectiveKey, string>>>): string | undefined {
  if (spec.requires?.some((k) => keys[k] === undefined)) return undefined;
  for (const r of spec.rules) {
    let missing = false;
    const name = r.replace(/<([a-z]+)>/g, (_m, k: string) => {
      const v = keys[k as ObjectiveKey];
      if (v === undefined) missing = true;
      return v ?? "";
    });
    if (!missing && Object.prototype.hasOwnProperty.call(pack.grammar, name)) return `{${name}}`;
  }
  return undefined;
}

/** Keys and template inputs the engine knows from the character itself. */
export function characterFacts(c: Character): { keys: Partial<Record<ObjectiveKey, string>>; inputs: Record<string, string> } {
  const gear = c.secret.treasonousGear[0]?.name;
  const power = c.secret.mutantPower;
  return {
    keys: { ...(c.mbd !== undefined && { duty: c.mbd }), ...(power !== undefined && { power: "any" }), ...(gear !== undefined && { gear: "any" }) },
    inputs: { my_name: c.name, ...(power !== undefined && { my_power: power }), ...(gear !== undefined && { my_gear: gear }) },
  };
}

// --- places: `{place_<roomTypeId>}` and `{place}` ----------------------------------------------------

interface PlaceContext {
  sector: Sector | undefined;
  readonly roomNames: Readonly<Record<string, string>>;
  readonly added: { typeId: string; subsectorId: string }[];
  readonly rng: RngCursor;
}

function placeResolver(ctx: PlaceContext): (name: string) => string | undefined {
  return (name) => {
    const sector = ctx.sector;
    if (name === "place") {
      const sub = sector?.subsectors.find((s) => s.id === sector.current);
      const rooms = sub?.floor?.rooms.filter((r) => !r.secret) ?? [];
      const r = rooms[ctx.rng.int(0, Math.max(0, rooms.length - 1))];
      return r && sub ? `the ${r.name} in ${sub.name}` : "somewhere nearby";
    }
    if (!name.startsWith("place_")) return undefined;
    const typeId = name.slice("place_".length);
    const label = sector?.roomTypes[typeId]?.name ?? ctx.roomNames[typeId] ?? typeId;
    if (!sector) return `the ${label}`;
    const where = sector.subsectors.filter((s) => (s.floor ? s.floor.rooms.some((r) => r.typeId === typeId && !r.secret) : s.roomTypeIds.includes(typeId)));
    const pick = where.find((s) => s.id === sector.current) ?? where[ctx.rng.int(0, Math.max(0, where.length - 1))];
    if (pick) return `the ${label} in ${pick.name}`;
    // Not in the sector: add it to an unvisited subsector if there is one and the type is known.
    const type = sector.roomTypes[typeId];
    const open = sector.subsectors.filter((s) => !s.floor);
    const target = open[ctx.rng.int(0, Math.max(0, open.length - 1))];
    if (!type || !target) return `a ${label}`;
    ctx.sector = { ...sector, subsectors: sector.subsectors.map((s) => (s === target ? { ...s, roomTypeIds: [...s.roomTypeIds, typeId] } : s)) };
    ctx.added.push({ typeId, subsectorId: target.id });
    return `the ${label} in ${target.name}`;
  };
}

// --- generation -------------------------------------------------------------------------------------

export interface MissionRequest {
  readonly excludeAi: boolean;
  /** Content ids the engine can't know from the character: society and service group. */
  readonly keys: Readonly<Record<CharacterId, Readonly<Partial<Record<"society" | "group", string>>>>>;
  /** First names for the NPC inputs. */
  readonly names: readonly string[];
  /** Room type id → name, for places when there is no sector. */
  readonly roomNames: Readonly<Record<string, string>>;
}

const CLEARANCE_HIGH = ["Y", "G", "B", "I"] as const;
const CLEARANCE_LOW = ["IR", "R", "O"] as const;

function randomInputs(rng: RngCursor, names: readonly string[], sector: Sector | undefined, grammar: Grammar): Record<string, string> {
  const letters = () => Array.from({ length: 3 }, () => String.fromCharCode(65 + rng.int(0, 25))).join("");
  const name = () => names[rng.int(0, Math.max(0, names.length - 1))] ?? "Pat";
  const home = sector?.code ?? letters();
  const clone = (cl: readonly string[]) => `${name()}-${cl[rng.int(0, cl.length - 1)] ?? "R"}-${home}-${String(rng.int(1, 6))}`;
  const inputs: Record<string, string> = { overdog_name: clone(CLEARANCE_HIGH), underdog_name: clone(CLEARANCE_LOW), sector_name: home };
  if (!Object.prototype.hasOwnProperty.call(grammar, "mission_name")) inputs.mission_name = `Mission ${letters()}-${String(rng.int(100, 999))}`;
  return inputs;
}

const tidy = (v: string) => v.replace(/[ \t]+\n/g, "\n").trim();

/** Expand one slot against the mission memo plus the slot's own inputs; returns the memo to keep (without the inputs). */
function expandSlot(rng: RngCursor, pack: MissionPack, memo: Readonly<Record<string, string>>, slot: Pick<MissionSlot, "expr" | "inputs">, excludeAi: boolean, ctx: PlaceContext) {
  const inputs = slot.inputs ?? {};
  const ex = new Expander(pack.grammar, rng, { ...memo, ...inputs }, { excludeAi, resolve: placeResolver(ctx) });
  const trace: ExpandTrace = { memoKeys: new Set(), ai: false };
  const value = tidy(ex.expand(slot.expr, trace));
  const kept = Object.fromEntries(Object.entries(ex.memo).filter(([k]) => !Object.prototype.hasOwnProperty.call(inputs, k)));
  return { value, trace, memo: kept };
}

/** The slots a pack asks for: sections, team objectives, then each character's objectives. */
function plannedSlots(pack: MissionPack, characters: readonly Character[], keys: MissionRequest["keys"]): Omit<MissionSlot, "value" | "ai" | "memoKeys">[] {
  const out: Omit<MissionSlot, "value" | "ai" | "memoKeys">[] = pack.sections.map((s, i) => ({ id: `s${String(i)}`, kind: "section", title: s.title, expr: s.expr, audience: s.audience, locked: false }));
  (pack.objectives ?? []).forEach((spec, i) => {
    const visibility = spec.visibility;
    const delivery = spec.delivery ?? "briefing";
    if (spec.scope === "team") {
      const expr = objectiveExpr(pack, spec, {});
      if (expr === undefined) return;
      for (let n = 0; n < (spec.count ?? 1); n++) {
        out.push({ id: `t${String(i)}.${String(n)}`, kind: "objective", title: spec.title, expr, audience: "players", visibility, delivery, delivered: false, locked: false });
      }
      return;
    }
    const hookRule = spec.hook !== undefined && Object.prototype.hasOwnProperty.call(pack.grammar, spec.hook) ? spec.hook : undefined;
    for (const c of characters) {
      const facts = characterFacts(c);
      const expr = objectiveExpr(pack, spec, { ...facts.keys, ...keys[c.id] });
      if (expr === undefined) continue;
      const id = `o${String(i)}:${c.id}`;
      out.push({ id, kind: "objective", title: `${spec.title}: ${c.name}`, expr, audience: visibility === "public" ? "players" : "gm", visibility, delivery, delivered: false, characterId: c.id, inputs: facts.inputs, locked: false });
      if (hookRule !== undefined && delivery === "later") {
        out.push({ id: `h${String(i)}:${c.id}`, kind: "hook", title: `Bait (${spec.title}): ${c.name}`, expr: `{${hookRule}}`, audience: "gm", visibility: "secret", characterId: c.id, objectiveId: id, inputs: facts.inputs, locked: false });
      }
    }
  });
  return out.slice(0, MAX_SLOTS);
}

export function generateMission(rng: RngCursor, pack: MissionPack, req: MissionRequest, characters: readonly Character[], sector: Sector | undefined): { mission: Mission; sector: Sector | undefined } {
  const ctx: PlaceContext = { sector, roomNames: req.roomNames, added: [], rng };
  let memo: Record<string, string> = randomInputs(rng, req.names, sector, pack.grammar);
  const slots: MissionSlot[] = [];
  for (const p of plannedSlots(pack, characters.slice(0, MAX_CHARACTERS), req.keys)) {
    // Siblings from the same rule (two complications, two team objectives) should differ.
    const siblings = slots.filter((s) => s.expr === p.expr && s.characterId === p.characterId).map((s) => s.value);
    let r = expandSlot(rng, pack, memo, p, req.excludeAi, ctx);
    for (let i = 0; i < 6 && siblings.includes(r.value); i++) r = expandSlot(rng, pack, memo, p, req.excludeAi, ctx);
    memo = r.memo;
    slots.push({ ...p, value: r.value, ai: r.trace.ai, memoKeys: [...r.trace.memoKeys] });
  }
  return {
    mission: { packId: pack.id, packName: pack.name, excludeAi: req.excludeAi, memo, slots, addedRooms: ctx.added, roomNames: req.roomNames, issued: false },
    sector: ctx.sector,
  };
}

// --- issuing ----------------------------------------------------------------------------------------

export function briefingOf(mission: Mission, characters: Readonly<Record<CharacterId, Character>>): MissionBriefing {
  const shown = (s: MissionSlot) => s.value !== "";
  const sections = mission.slots.filter((s) => s.kind === "section" && s.audience === "players" && shown(s));
  const [first, ...rest] = sections;
  const titled = first !== undefined && /name|title/i.test(first.title);
  const atBriefing = (s: MissionSlot) => s.kind === "objective" && s.visibility === "public" && s.delivery !== "later" && shown(s);
  const team = mission.slots.filter((s) => atBriefing(s) && s.characterId === undefined);
  const each = mission.slots.filter((s) => atBriefing(s) && s.characterId !== undefined);
  return {
    title: titled ? first.value : mission.packName,
    sections: [
      ...(titled ? rest : sections).map((s) => ({ title: s.title, text: s.value })),
      ...(team.length > 0 ? [{ title: "Team objectives", text: team.map((s) => `• ${s.value}`).join("\n") }] : []),
      ...(each.length > 0
        ? [{ title: "Assignments", text: each.map((s) => `• ${characters[s.characterId ?? ""]?.name ?? "?"}: ${s.value}`).join("\n") }]
        : []),
    ],
  };
}

/** A pack template for a hand-written slot: a section of the same title, or an objective spec of the same kind. */
export function suggestExpr(pack: MissionPack, slot: MissionSlot, characters: Readonly<Record<CharacterId, Character>>): string | undefined {
  const norm = (t: string) => t.toLowerCase().replace(/:.*$/, "").trim();
  if (slot.kind === "section") {
    // Same title; else a shared word (objective/goal/task count as "briefing"); else any section for the same audience but the name.
    const words = (t: string) => new Set(norm(t).split(/\W+/).map((w) => (/^(objective|goal|task|orders?)s?$/.test(w) ? "briefing" : w)).filter((w) => w.length > 2));
    const mine = words(slot.title);
    const same = pack.sections.find((s) => norm(s.title) === norm(slot.title)) ?? pack.sections.find((s) => [...words(s.title)].some((w) => mine.has(w)));
    return (same ?? pack.sections.find((s) => s.audience === slot.audience && !/name|title/i.test(s.title)))?.expr;
  }
  if (slot.kind === "hook") return undefined;
  const c = slot.characterId !== undefined ? characters[slot.characterId] : undefined;
  const keys = c ? characterFacts(c).keys : {};
  const specs = (pack.objectives ?? []).filter((s) => s.visibility === slot.visibility && (s.scope === "each") === (c !== undefined));
  const ordered = [...specs.filter((s) => norm(s.title) === norm(slot.title)), ...specs];
  for (const spec of ordered) {
    const expr = objectiveExpr(pack, spec, keys);
    if (expr !== undefined) return expr;
  }
  return undefined;
}

/** A blank mission to write by hand (D24): just its name. */
export function blankMission(title: string, pack: MissionPack | undefined, memo: Readonly<Record<string, string>> = {}): Mission {
  const name = title.trim() === "" ? "Untitled mission" : title.trim();
  return {
    packId: pack?.id ?? "hand",
    packName: name,
    excludeAi: false,
    memo,
    slots: [{ id: "x0", kind: "section", title: "Mission name", expr: "", audience: "players", value: name, locked: false, ai: false, memoKeys: [] }],
    addedRooms: [],
    roomNames: {},
    issued: false,
  };
}

// --- actions ----------------------------------------------------------------------------------------

type MissionAction = Extract<
  Action,
  {
    type:
      | "deliverObjective"
      | "setMissionPack"
      | "generateMission"
      | "rerollMissionSlot"
      | "offerMissionOptions"
      | "pickMissionOption"
      | "editMissionSlot"
      | "rerollMission"
      | "issueMission"
      | "clearMission"
      | "newMission"
      | "addMissionSlot"
      | "removeMissionSlot"
      | "moveMissionSlot";
  }
>;

export interface MissionStep {
  readonly state: GameState;
  readonly content: readonly ContentEventBody[];
}

const withoutOptions = (s: MissionSlot): MissionSlot => {
  const { options: _o, ...rest } = s;
  void _o;
  return rest;
};

export function applyMissionAction(state: GameState, action: MissionAction): MissionStep | string {
  if (action.by.kind !== "gm") return "only the GM writes missions";
  const gm = { kind: "gm" } as const;
  const updated = (s: GameState, change: string): MissionStep => ({ state: s, content: [{ type: "missionUpdated", by: action.by, audience: gm, change }] });
  if (action.type === "setMissionPack") {
    if (!validMissionPack(action.pack)) return "invalid mission pack";
    return updated({ ...state, missionPack: action.pack }, "pack");
  }
  const pack = state.missionPack;
  if (action.type === "generateMission") {
    if (!pack) return "no mission pack loaded";
    if (!Array.isArray(action.names) || action.names.length === 0 || action.names.length > 1000) return "names needed";
    if (typeof action.roomNames !== "object" || action.roomNames === null || Object.keys(action.roomNames).length > 500) return "bad room names";
    if (typeof action.keys !== "object" || action.keys === null) return "bad keys";
    for (const [id, k] of Object.entries(action.keys)) {
      if (!state.characters[id]) return `no character ${id}`;
      if (!Object.entries(k).every(([key, v]) => (key === "society" || key === "group") && typeof v === "string" && /^[A-Za-z0-9_]{1,40}$/.test(v))) return "bad keys";
    }
    const rng = new RngCursor(state.rng);
    const { mission, sector } = generateMission(rng, pack, action, Object.values(state.characters), state.sector);
    return updated({ ...state, rng: rng.state, mission, ...(sector !== undefined && { sector }) }, "generated");
  }
  if (action.type === "newMission") {
    if (typeof action.title !== "string" || action.title.length > 200) return "title too long";
    if (action.names !== undefined && (!Array.isArray(action.names) || action.names.length > 1000)) return "bad names";
    // The patron, target and sector names Suggest may need later (same inputs as a generated mission).
    const rng = new RngCursor(state.rng);
    const memo = randomInputs(rng, action.names ?? [], state.sector, pack?.grammar ?? {});
    return updated({ ...state, rng: rng.state, mission: blankMission(action.title, pack, memo) }, "generated");
  }
  const mission = state.mission;
  if (!mission) return "no mission";
  if (action.type === "clearMission") {
    const { mission: _m, ...rest } = state;
    void _m;
    return updated(rest, "cleared");
  }
  const giveTo = (chars: GameState["characters"], slot: MissionSlot) => {
    let characters = chars;
    const ids = slot.characterId === undefined ? Object.keys(characters) : [slot.characterId];
    for (const id of ids) {
      const c = characters[id];
      if (!c) continue;
      characters = {
        ...characters,
        [id]:
          slot.visibility === "secret"
            ? { ...c, secret: { ...c.secret, objectives: [...(c.secret.objectives ?? []), slot.value] } }
            : { ...c, objectives: [...(c.objectives ?? []), slot.value] },
      };
    }
    return characters;
  };
  const owners = (slot: MissionSlot, chars: GameState["characters"]) =>
    (slot.characterId === undefined ? Object.values(chars) : [chars[slot.characterId]]).flatMap((c) => (c?.owner !== undefined ? [c] : []));
  if (action.type === "issueMission") {
    if (mission.issued) return "already issued; deliver the remaining objectives as play brings them up";
    const content: ContentEventBody[] = [{ type: "missionIssued", by: action.by, audience: { kind: "all" }, briefing: briefingOf(mission, state.characters) }];
    let characters = state.characters;
    const now = mission.slots.filter((s) => s.kind === "objective" && s.delivery !== "later" && s.value !== "");
    for (const s of now) characters = giveTo(characters, s);
    // Secret objectives handed out at the briefing, and bait notes for the later ones: each to its owner only.
    for (const c of Object.values(characters)) {
      if (c.owner === undefined) continue;
      const secret = now.filter((s) => s.visibility === "secret" && (s.characterId === c.id || s.characterId === undefined)).map((s) => s.value);
      if (secret.length > 0) content.push({ type: "objectiveIssued", by: action.by, audience: { kind: "players", playerIds: [c.owner] }, characterId: c.id, objectives: secret });
      for (const h of mission.slots.filter((s) => s.kind === "hook" && s.characterId === c.id && s.value !== "")) {
        content.push({ type: "hookSent", by: action.by, audience: { kind: "players", playerIds: [c.owner] }, characterId: c.id, text: h.value });
      }
    }
    const nowIds = new Set(now.map((s) => s.id));
    const slots = mission.slots.map((s) => (nowIds.has(s.id) ? { ...s, delivered: true } : s));
    return { state: { ...state, characters, mission: { ...mission, slots, issued: true } }, content };
  }
  if (action.type === "deliverObjective") {
    const slot = mission.slots.find((s) => s.id === action.slotId);
    if (!slot || slot.kind !== "objective") return `no objective ${action.slotId}`;
    if (!mission.issued) return "issue the mission first";
    if (slot.delivered === true) return "already delivered";
    const characters = giveTo(state.characters, slot);
    const content: ContentEventBody[] =
      slot.visibility === "secret"
        ? owners(slot, characters).map((c) => ({ type: "objectiveIssued", by: action.by, audience: { kind: "players", playerIds: [c.owner as string] }, characterId: c.id, objectives: [slot.value] }))
        : [{ type: "objectiveDelivered", by: action.by, audience: { kind: "all" }, ...(slot.characterId !== undefined && { characterId: slot.characterId }), text: slot.value }];
    const slots = mission.slots.map((s) => (s.id === slot.id ? { ...s, delivered: true } : s));
    return { state: { ...state, characters, mission: { ...mission, slots } }, content };
  }
  const setSlot = (m: Mission, id: string, f: (s: MissionSlot) => MissionSlot): Mission => ({ ...m, slots: m.slots.map((s) => (s.id === id ? f(s) : s)) });
  if (action.type === "addMissionSlot") {
    if (mission.slots.length >= MAX_SLOTS - 1) return `at most ${String(MAX_SLOTS)} slots`;
    if (action.kind !== "section" && action.kind !== "objective") return "a slot is a section or an objective";
    for (const t of [action.title, action.value ?? "", action.bait ?? ""]) if (typeof t !== "string" || t.length > 5000) return "text too long";
    if (action.title.trim() === "") return "a slot needs a title";
    if (action.characterId !== undefined && !state.characters[action.characterId]) return `no character ${action.characterId}`;
    const free = (prefix: string) => {
      let n = 1;
      while (mission.slots.some((s) => s.id === `${prefix}${String(n)}`)) n++;
      return `${prefix}${String(n)}`;
    };
    const base = { expr: "", value: action.value ?? "", locked: false, ai: false, memoKeys: [] as string[], title: action.title.trim() };
    const c = action.characterId !== undefined ? state.characters[action.characterId] : undefined;
    const inputs = c ? characterFacts(c).inputs : undefined;
    const added: MissionSlot[] = [];
    if (action.kind === "section") {
      added.push({ ...base, id: free("x"), kind: "section", audience: action.audience ?? "players" });
    } else {
      const visibility = action.visibility ?? "public";
      const delivery = action.delivery ?? "briefing";
      if (mission.issued && delivery === "briefing") return "the briefing is over: add it as found in play";
      const id = free("x");
      added.push({
        ...base,
        id,
        kind: "objective",
        audience: visibility === "public" ? "players" : "gm",
        visibility,
        delivery,
        delivered: false,
        ...(c && { characterId: c.id }),
        ...(inputs && { inputs }),
      });
      if (action.bait !== undefined && action.bait.trim() !== "") {
        if (!c || delivery !== "later") return "a bait note needs a Troubleshooter and an objective found in play";
        added.push({ ...base, id: `${id}h`, kind: "hook", title: `Bait: ${c.name}`, value: action.bait.trim(), audience: "gm", visibility: "secret", characterId: c.id, objectiveId: id, ...(inputs && { inputs }) });
      }
    }
    return updated({ ...state, mission: { ...mission, slots: [...mission.slots, ...added] } }, "slot added");
  }
  if (action.type === "removeMissionSlot") {
    if (!mission.slots.some((s) => s.id === action.slotId)) return `no slot ${action.slotId}`;
    // An objective's bait note goes with it.
    const slots = mission.slots.filter((s) => s.id !== action.slotId && s.objectiveId !== action.slotId);
    return updated({ ...state, mission: { ...mission, slots } }, "slot removed");
  }
  if (action.type === "moveMissionSlot") {
    const i = mission.slots.findIndex((s) => s.id === action.slotId);
    const j = i + (action.delta < 0 ? -1 : 1);
    if (i < 0 || j < 0 || j >= mission.slots.length) return "can't move it there";
    const slots = [...mission.slots];
    [slots[i], slots[j]] = [slots[j] as MissionSlot, slots[i] as MissionSlot];
    return updated({ ...state, mission: { ...mission, slots } }, "slot moved");
  }
  if (action.type === "rerollMission") {
    if (!pack || pack.id !== mission.packId) return "the mission's pack is no longer loaded";
    // Keep only what locked slots drew on (and the main NPCs); everything else is drawn again.
    const keep = new Set(mission.slots.filter((s) => s.locked).flatMap((s) => s.memoKeys));
    let memo: Record<string, string> = Object.fromEntries(
      Object.entries(mission.memo).filter(([k]) => keep.has(k) || ["overdog_name", "underdog_name", "sector_name", "mission_name"].includes(k)),
    );
    const rng = new RngCursor(state.rng);
    const ctx: PlaceContext = { sector: state.sector, roomNames: mission.roomNames, added: [], rng };
    const slots: MissionSlot[] = [];
    for (const s of mission.slots) {
      if (s.locked) {
        slots.push(s);
        continue;
      }
      const siblings = [...slots, ...mission.slots.filter((x) => x.locked)].filter((x) => x !== s && x.expr === s.expr && x.characterId === s.characterId).map((x) => x.value);
      let r = expandSlot(rng, pack, memo, s, mission.excludeAi, ctx);
      for (let i = 0; i < 6 && siblings.includes(r.value); i++) r = expandSlot(rng, pack, memo, s, mission.excludeAi, ctx);
      memo = r.memo;
      slots.push({ ...withoutOptions(s), value: r.value, ai: r.trace.ai, memoKeys: [...r.trace.memoKeys] });
    }
    const next: Mission = { ...mission, memo, slots, addedRooms: [...mission.addedRooms, ...ctx.added] };
    return updated({ ...state, rng: rng.state, mission: next, ...(ctx.sector !== undefined && { sector: ctx.sector }) }, "rerolled");
  }
  const found = mission.slots.find((s) => s.id === action.slotId);
  if (!found) return `no slot ${action.slotId}`;
  let slot: MissionSlot = found;
  switch (action.type) {
    case "rerollMissionSlot":
    case "offerMissionOptions": {
      if (!pack) return "load a mission pack to get suggestions";
      if (slot.locked) return "that slot is locked";
      // A hand-written slot borrows a template from the loaded pack (Suggest, D24).
      const expr = slot.expr !== "" ? slot.expr : suggestExpr(pack, slot, state.characters);
      if (expr === undefined) return "nothing in the pack fits this slot";
      if (!referencedRules(expr).every((r) => r.startsWith("place") || r.startsWith("my_") || Object.prototype.hasOwnProperty.call(pack.grammar, r) || Object.prototype.hasOwnProperty.call(mission.memo, r))) {
        return "this slot's template isn't in the loaded pack";
      }
      if (expr !== slot.expr) slot = { ...slot, expr };
      const rng = new RngCursor(state.rng);
      const ctx: PlaceContext = { sector: state.sector, roomNames: mission.roomNames, added: [], rng };
      let memo = mission.memo;
      const siblings = mission.slots.filter((s) => s !== slot && s.expr === slot.expr && s.characterId === slot.characterId).map((s) => s.value);
      const draw = (avoid: readonly string[]) => {
        let r = expandSlot(rng, pack, memo, slot, mission.excludeAi, ctx);
        for (let i = 0; i < 6 && avoid.includes(r.value); i++) r = expandSlot(rng, pack, memo, slot, mission.excludeAi, ctx);
        memo = r.memo;
        return r;
      };
      let next: Mission;
      if (action.type === "rerollMissionSlot") {
        const r = draw([slot.value, ...siblings]);
        next = setSlot(mission, slot.id, (x) => ({ ...withoutOptions(x), expr, value: r.value, ai: r.trace.ai, memoKeys: [...r.trace.memoKeys] }));
      } else {
        const options: string[] = [];
        for (let i = 0; i < 3; i++) options.push(draw([slot.value, ...siblings, ...options]).value);
        next = setSlot(mission, slot.id, (x) => ({ ...x, expr, options }));
      }
      next = { ...next, memo, addedRooms: [...mission.addedRooms, ...ctx.added] };
      return updated({ ...state, rng: rng.state, mission: next, ...(ctx.sector !== undefined && { sector: ctx.sector }) }, "slot");
    }
    case "pickMissionOption": {
      const value = slot.options?.[action.index];
      if (value === undefined) return "no such option";
      return updated({ ...state, mission: setSlot(mission, slot.id, (x) => ({ ...withoutOptions(x), value })) }, "slot");
    }
    case "editMissionSlot": {
      if (action.value !== undefined && (typeof action.value !== "string" || action.value.length > 5000)) return "text too long";
      return updated(
        {
          ...state,
          mission: setSlot(mission, slot.id, (x) => ({
            ...x,
            ...(action.value !== undefined && { value: action.value }),
            ...(action.locked !== undefined && { locked: action.locked }),
            ...(action.audience !== undefined && slot.kind === "section" && { audience: action.audience }),
            ...(action.title !== undefined && action.title.trim() !== "" && action.title.length <= 200 && { title: action.title.trim() }),
            ...(action.visibility !== undefined && slot.kind === "objective" && { visibility: action.visibility, audience: action.visibility === "public" ? ("players" as const) : ("gm" as const) }),
            ...(action.delivery !== undefined && slot.kind === "objective" && slot.delivered !== true && { delivery: action.delivery }),
          })),
        },
        "slot",
      );
    }
  }
}

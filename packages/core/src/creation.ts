import {
  blankCharacter,
  RATING_MAX,
  RATING_MIN,
  SKILLS,
  SKILLS_BY_STAT,
  STATS,
  validateCharacterData,
  type CharacterData,
  type GearItem,
  type Skill,
  type Stat,
} from "./character.js";
import type { GameState } from "./state.js";
import type { Action, ContentEventBody, PlayerId } from "./types.js";

/**
 * Guided character creation (pp. 20–23). Players run it from their own clients; the GM
 * starts it, can act for any seat, and finishes it, which creates the characters. Core
 * holds no book data: the GM passes the tables in (from the content package).
 *
 * Skill draft (p20): rounds N = 1…5. In each round every seat, starting from the round's
 * start seat and going clockwise, picks an empty Skill at +N; the next seat clockwise
 * takes that Skill at −N, or the next open Skill after it if they already rated it
 * (p21 box: down the list, Violence wraps to Brains). The start seat moves one place
 * clockwise each round. Guns starts at +2.
 * Non-competitive option (p21): each player sets +1…+5 and −1…−5 on ten Skills.
 */

export const DRAFT_ROUNDS = 5;
export const MAX_SEATS = 12;

export interface CreationTables {
  readonly serviceGroups: readonly { readonly id: string; readonly name: string; readonly stat: Stat; readonly minusSkills: readonly Skill[] }[];
  readonly societies: readonly { readonly id: string; readonly name: string; readonly plusSkill: Skill; readonly minusSkill: Skill }[];
  readonly powers: readonly { readonly id: string; readonly name: string }[];
  /** Assigned to everyone at the end (p21: Red laser pistol and Red reflec armour). */
  readonly startingGear: readonly GearItem[];
}

export interface CreationSeat {
  readonly playerId: PlayerId;
  readonly name?: string;
  readonly sector: string;
  readonly serviceGroupId?: string;
  /** Secret (p16): only this player and the GM see it. */
  readonly societyId?: string;
  /** Secret (p16). */
  readonly powerId?: string;
  readonly violenceButton?: string;
  readonly treasonButton?: string;
  /** Rated Skills so far; Guns starts at +2. Unrated Skills end at 0. */
  readonly skills: Readonly<Partial<Record<Skill, number>>>;
}

export interface CreationState {
  readonly mode: "draft" | "free";
  /** Clockwise. */
  readonly seats: readonly CreationSeat[];
  readonly tables: CreationTables;
  /** Draft: the current round (+N/−N), DRAFT_ROUNDS + 1 once done. */
  readonly round: number;
  readonly startSeat: number;
  /** Picks made this round. The picker is seats[(startSeat + turn) % n]. */
  readonly turn: number;
}

/** What a draft pick did, for the log and chat. */
export interface DraftPick {
  readonly round: number;
  readonly picker: PlayerId;
  readonly skill: Skill;
  readonly receiver: PlayerId;
  readonly receiverSkill: Skill;
}

export function draftDone(c: CreationState): boolean {
  return c.mode === "draft" && c.round > DRAFT_ROUNDS;
}

/** Index of the seat whose pick it is, or undefined (free mode or draft done). */
export function currentPicker(c: CreationState): number | undefined {
  if (c.mode !== "draft" || draftDone(c)) return undefined;
  return (c.startSeat + c.turn) % c.seats.length;
}

/** The Skill a receiver actually takes (p21 box): `skill`, or the next one they haven't rated. */
export function receiverSkill(rated: Readonly<Partial<Record<Skill, number>>>, skill: Skill): Skill | undefined {
  const start = SKILLS.indexOf(skill);
  for (let i = 0; i < SKILLS.length; i++) {
    const s = SKILLS[(start + i) % SKILLS.length];
    if (s !== undefined && rated[s] === undefined) return s;
  }
  return undefined;
}

export function newSeat(playerId: PlayerId, sector: string): CreationSeat {
  return { playerId, sector, skills: { guns: 2 } };
}

/** Seats' Skills are complete: the draft ran out, or this seat set its free ratings. */
export function skillsDone(c: CreationState, seat: CreationSeat): boolean {
  return c.mode === "draft" ? draftDone(c) : Object.keys(seat.skills).length === 11;
}

/** What a seat still needs before the GM can finish, as short labels. */
export function missingFor(c: CreationState, seat: CreationSeat): string[] {
  const missing: string[] = [];
  if (!seat.name?.trim()) missing.push("name");
  if (!c.tables.serviceGroups.some((g) => g.id === seat.serviceGroupId)) missing.push("service group");
  if (!c.tables.societies.some((s) => s.id === seat.societyId)) missing.push("secret society");
  if (!c.tables.powers.some((p) => p.id === seat.powerId)) missing.push("mutant power");
  if (!seat.violenceButton?.trim()) missing.push("Violence button");
  if (!seat.treasonButton?.trim()) missing.push("Treason button");
  if (!skillsDone(c, seat)) missing.push("Skills");
  return missing;
}

/** Draft pick by the current picker. Returns the new state and what happened, or an error. */
export function draftSkill(c: CreationState, skill: Skill): { creation: CreationState; pick: DraftPick } | string {
  const pickerIndex = currentPicker(c);
  if (pickerIndex === undefined) return "the draft is not running";
  if (!SKILLS.includes(skill)) return "unknown Skill";
  const picker = c.seats[pickerIndex];
  if (!picker) return "no such seat";
  if (picker.skills[skill] !== undefined) return "pick a Skill you haven't rated yet";
  const n = c.round;
  const seats = [...c.seats];
  seats[pickerIndex] = { ...picker, skills: { ...picker.skills, [skill]: n } };
  const receiverIndex = (pickerIndex + 1) % seats.length;
  const receiver = seats[receiverIndex];
  if (!receiver) return "no such seat";
  const taken = receiverSkill(receiver.skills, skill);
  if (taken === undefined) return "no open Skill left for the next player";
  seats[receiverIndex] = { ...receiver, skills: { ...receiver.skills, [taken]: -n } };
  const turn = c.turn + 1;
  const roundOver = turn >= seats.length;
  const creation: CreationState = {
    ...c,
    seats,
    turn: roundOver ? 0 : turn,
    round: roundOver ? n + 1 : n,
    startSeat: roundOver ? (c.startSeat + 1) % seats.length : c.startSeat,
  };
  return { creation, pick: { round: n, picker: picker.playerId, skill, receiver: receiver.playerId, receiverSkill: taken } };
}

/** Non-competitive ratings: exactly one Skill at each of +1…+5 and −1…−5, never Guns. */
export function validateFreeSkills(input: unknown): Partial<Record<Skill, number>> | string {
  if (typeof input !== "object" || input === null || Array.isArray(input)) return "ratings must be an object";
  const entries = Object.entries(input);
  if (entries.length !== 10) return "rate exactly ten Skills";
  const values = new Set<number>();
  for (const [skill, value] of entries) {
    if (!(SKILLS as readonly string[]).includes(skill)) return `unknown Skill ${skill}`;
    if (skill === "guns") return "Guns stays at +2";
    if (!Number.isInteger(value) || value === 0 || Math.abs(value as number) > 5) return "ratings are +1…+5 and −1…−5";
    if (values.has(value as number)) return "use each of +1…+5 and −1…−5 once";
    values.add(value as number);
  }
  return Object.fromEntries(entries) as Partial<Record<Skill, number>>;
}

const clamp = (v: number) => Math.min(RATING_MAX, Math.max(RATING_MIN, v));

/**
 * The finished Troubleshooter (pp. 20–21): unrated Skills 0; each Stat = its positive
 * Skills (counted before modifiers); service group +1 Stat, −1 two Skills; society
 * +2/−2 Skills; all capped at ±5 (excess lost); 8 Moxie, 200 XP, starting gear.
 */
export function finishedCharacter(c: CreationState, seat: CreationSeat): CharacterData | string {
  const missing = missingFor(c, seat);
  if (missing.length > 0) return `${seat.name ?? seat.playerId} still needs: ${missing.join(", ")}`;
  const group = c.tables.serviceGroups.find((g) => g.id === seat.serviceGroupId);
  const society = c.tables.societies.find((s) => s.id === seat.societyId);
  const power = c.tables.powers.find((p) => p.id === seat.powerId);
  if (!group || !society || !power) return "unknown pick";
  const skills = Object.fromEntries(SKILLS.map((s) => [s, seat.skills[s] ?? 0])) as Record<Skill, number>;
  const stats = Object.fromEntries(STATS.map((st) => [st, SKILLS_BY_STAT[st].filter((s) => skills[s] > 0).length])) as Record<Stat, number>;
  stats[group.stat] = clamp(stats[group.stat] + 1);
  for (const s of group.minusSkills) skills[s] = clamp(skills[s] - 1);
  skills[society.plusSkill] = clamp(skills[society.plusSkill] + 2);
  skills[society.minusSkill] = clamp(skills[society.minusSkill] - 2);
  const base = blankCharacter(seat.name?.trim() ?? "");
  const data: CharacterData = {
    ...base,
    owner: seat.playerId,
    sector: seat.sector,
    serviceGroup: group.name,
    stats,
    skills,
    buttons: { violence: [seat.violenceButton?.trim() ?? ""], treason: [seat.treasonButton?.trim() ?? ""] },
    gear: c.tables.startingGear,
    secret: { ...base.secret, society: society.name, mutantPower: power.name },
  };
  return validateCharacterData(data);
}

/** A seat as other players may see it: no society or power. */
export function publicSeat(seat: CreationSeat): CreationSeat {
  const { societyId: _s, powerId: _p, ...rest } = seat;
  void _s;
  void _p;
  return rest;
}

// --- Actions ------------------------------------------------------------------------------

type CreationAction = Extract<
  Action,
  { type: "startCreation" | "setCreationDetails" | "draftSkill" | "setFreeSkills" | "finishCreation" | "cancelCreation" }
>;

export interface CreationStep {
  readonly state: GameState;
  readonly content: readonly ContentEventBody[];
  /** Characters created by finishing, for the GM log. */
  readonly created: readonly { readonly id: string; readonly name: string }[];
}

const isId = (v: unknown): v is string => typeof v === "string" && v.length > 0 && v.length <= 60;
const textOk = (v: unknown, max: number) => typeof v === "string" && v.trim() !== "" && v.length <= max;

export function validTables(t: unknown): t is CreationTables {
  if (typeof t !== "object" || t === null) return false;
  const x = t as Partial<CreationTables>;
  const skill = (v: unknown) => (SKILLS as readonly unknown[]).includes(v);
  return (
    Array.isArray(x.serviceGroups) &&
    x.serviceGroups.length > 0 &&
    x.serviceGroups.every((g) => isId(g.id) && textOk(g.name, 100) && (STATS as readonly unknown[]).includes(g.stat) && Array.isArray(g.minusSkills) && g.minusSkills.every(skill)) &&
    Array.isArray(x.societies) &&
    x.societies.length > 0 &&
    x.societies.every((o) => isId(o.id) && textOk(o.name, 100) && skill(o.plusSkill) && skill(o.minusSkill)) &&
    Array.isArray(x.powers) &&
    x.powers.length > 0 &&
    x.powers.every((o) => isId(o.id) && textOk(o.name, 100)) &&
    Array.isArray(x.startingGear) &&
    x.startingGear.length <= 20
  );
}

export function applyCreationAction(state: GameState, action: CreationAction): CreationStep | string {
  const gm = action.by.kind === "gm";
  const done = (s: GameState, content: ContentEventBody[] = [], created: CreationStep["created"] = []): CreationStep => ({ state: s, content, created });
  const all = { kind: "all" } as const;
  const gmOnly = { kind: "gm" } as const;
  if (action.type === "startCreation") {
    if (!gm) return "only the GM starts character creation";
    if (state.creation) return "character creation is already running";
    if (action.mode !== "draft" && action.mode !== "free") return "mode must be draft or free";
    if (!validTables(action.tables)) return "invalid creation tables";
    const ids = action.seats.map((x) => x.playerId);
    if (ids.length === 0 || ids.length > MAX_SEATS) return `seat 1–${String(MAX_SEATS)} players`;
    if (new Set(ids).size !== ids.length || !ids.every(isId)) return "each player takes one seat";
    if (!action.seats.every((x) => /^[A-Z]{3}$/.test(x.sector))) return "sectors are three capital letters";
    const creation: CreationState = {
      mode: action.mode,
      seats: action.seats.map((x) => newSeat(x.playerId, x.sector)),
      tables: action.tables,
      round: 1,
      startSeat: 0,
      turn: 0,
    };
    return done({ ...state, creation }, [{ type: "creationUpdated", by: action.by, audience: all, change: "started", mode: action.mode }]);
  }
  const c = state.creation;
  if (!c) return "character creation is not running";
  const seatIndex = (playerId: PlayerId) => c.seats.findIndex((x) => x.playerId === playerId);
  const mine = (playerId: PlayerId) => gm || (action.by.kind === "player" && action.by.playerId === playerId);
  const withSeat = (i: number, seat: CreationSeat): CreationState => ({ ...c, seats: c.seats.map((x, j) => (j === i ? seat : x)) });

  switch (action.type) {
    case "setCreationDetails": {
      const i = seatIndex(action.playerId);
      const seat = c.seats[i];
      if (!seat) return "that player has no seat";
      if (!mine(action.playerId)) return "you can only fill in your own Troubleshooter";
      const next: Record<string, unknown> = { ...seat };
      const text = (key: "name" | "violenceButton" | "treasonButton", max: number) => {
        const v = action[key];
        if (v === undefined) return undefined;
        if (v.trim() === "") {
          next[key] = undefined; // cleared; stripped below
          return undefined;
        }
        if (v.length > max) return `${key} is too long`;
        next[key] = v.trim();
        return undefined;
      };
      const bad = text("name", 40) ?? text("violenceButton", 500) ?? text("treasonButton", 500);
      if (bad) return bad;
      if (action.name !== undefined && action.name.trim() !== "" && !/^[A-Za-z][A-Za-z' ]*$/.test(action.name.trim())) return "a clone name is letters only";
      const pick = (key: "serviceGroupId" | "societyId" | "powerId", list: readonly { id: string }[]) => {
        const v = action[key];
        if (v === undefined) return undefined;
        if (!list.some((x) => x.id === v)) return `unknown ${key.replace("Id", "")}`;
        next[key] = v;
        return undefined;
      };
      const badPick = pick("serviceGroupId", c.tables.serviceGroups) ?? pick("societyId", c.tables.societies) ?? pick("powerId", c.tables.powers);
      if (badPick) return badPick;
      if (action.sector !== undefined) {
        if (!gm) return "the GM assigns sectors";
        if (!/^[A-Z]{3}$/.test(action.sector)) return "sectors are three capital letters";
        next.sector = action.sector;
      }
      const cleaned = Object.fromEntries(Object.entries(next).filter(([, v]) => v !== undefined)) as unknown as CreationSeat;
      return done({ ...state, creation: withSeat(i, cleaned) }, [
        { type: "creationUpdated", by: action.by, audience: gmOnly, change: "details", playerId: action.playerId },
      ]);
    }
    case "draftSkill": {
      const picker = currentPicker(c);
      const seat = picker !== undefined ? c.seats[picker] : undefined;
      if (!seat) return "the draft is not running";
      if (!mine(seat.playerId)) return "it is not your pick";
      const r = draftSkill(c, action.skill);
      if (typeof r === "string") return r;
      return done({ ...state, creation: r.creation }, [{ type: "creationUpdated", by: action.by, audience: all, change: "drafted", pick: r.pick }]);
    }
    case "setFreeSkills": {
      if (c.mode !== "free") return "this creation uses the Skill draft";
      const i = seatIndex(action.playerId);
      const seat = c.seats[i];
      if (!seat) return "that player has no seat";
      if (!mine(action.playerId)) return "you can only rate your own Skills";
      const ratings = validateFreeSkills(action.ratings);
      if (typeof ratings === "string") return ratings;
      return done({ ...state, creation: withSeat(i, { ...seat, skills: { guns: 2, ...ratings } }) }, [
        { type: "creationUpdated", by: action.by, audience: gmOnly, change: "details", playerId: action.playerId },
      ]);
    }
    case "finishCreation": {
      if (!gm) return "only the GM finishes character creation";
      let s: GameState = state;
      const created: { id: string; name: string }[] = [];
      for (const seat of c.seats) {
        const data = finishedCharacter(c, seat);
        if (typeof data === "string") return data;
        const id = `c${String(s.nextCharacterId)}`;
        s = { ...s, characters: { ...s.characters, [id]: { ...data, id } }, nextCharacterId: s.nextCharacterId + 1 };
        created.push({ id, name: data.name });
      }
      const { creation: _done, ...rest } = s;
      void _done;
      return done(rest, [{ type: "creationUpdated", by: action.by, audience: all, change: "finished" }], created);
    }
    case "cancelCreation": {
      if (!gm) return "only the GM cancels character creation";
      const { creation: _gone, ...rest } = state;
      void _gone;
      return done(rest, [{ type: "creationUpdated", by: action.by, audience: all, change: "cancelled" }]);
    }
  }
}

import {
  clearanceIndex,
  FLAGS,
  MAX_MOXIE,
  RATING_MIN,
  STATS,
  WOUNDS,
  type Character,
  type CharacterId,
  type Wound,
} from "./character.js";
import type { RollSession } from "./roll.js";
import type { GameState } from "./state.js";
import type { Action, Audience, ContentEventBody, Issuer } from "./types.js";
import { applyGenericWound, applySpecificWound, healWounds, woundForMargin, type WoundBoxes } from "./wounds.js";

/**
 * Phase C consequences: wounds, Moxie, Losing It, XP, Treason, corrections, clones,
 * accusations, mutant powers and favours. Pure; the engine turns the result into events.
 * Most are GM actions (✋ in the inventory): the engine applies the rule, the GM decides
 * when it applies.
 */

export const NEW_CLONE_MOXIE = 4; // p35
export const MAX_STARS = FLAGS.length - 1;

export interface Accusation {
  readonly id: number;
  readonly accuserId: CharacterId;
  readonly accusedId: CharacterId;
  readonly charge: string;
  readonly evidence?: string;
  /** Reported to the Computer only (GM and accuser), not announced. */
  readonly private: boolean;
  /** Same clearance: the Computer (GM) decides whether a star is given at all (p46). */
  readonly sameClearance: boolean;
}

export interface PowerUse {
  readonly id: number;
  readonly characterId: CharacterId;
  readonly power: string;
  readonly target: string;
  /** Spent when the note is passed (p42). */
  readonly moxie: number;
  /** The action announced aloud; its roll sets how well the power works. */
  readonly cover: string;
}

export interface FavourRequest {
  readonly id: number;
  readonly characterId: CharacterId;
  readonly source: "serviceGroup" | "secretSociety";
  readonly request: string;
  readonly phase: "requested" | "priced";
  /** Moxie price set by the GM (1–5). */
  readonly cost?: number;
  /** The usual price, when picked from the group's or society's menu (M3.6); the GM still names the price. */
  readonly typicalCost?: number;
}

export type Correction =
  | "execution"
  | "warning"
  | "throttling"
  | "fine"
  | "prescription"
  | "publicHating"
  | "brainscrub"
  | "deletion";

/** A line for the GM log about a character. */
export interface CharacterLog {
  readonly characterId: CharacterId;
  readonly name: string;
  readonly reason: string;
}

export interface ConsequenceStep {
  readonly state: GameState;
  readonly content: readonly ContentEventBody[];
  readonly log: readonly CharacterLog[];
}

type ConsequenceAction = Extract<
  Action,
  {
    type:
      | "applyWound"
      | "healWounds"
      | "adjustMoxie"
      | "startLosingIt"
      | "adjustXp"
      | "adjustTreason"
      | "applyCorrection"
      | "newClone"
      | "accuse"
      | "resolveAccusation"
      | "usePower"
      | "closePower"
      | "requestFavour"
      | "priceFavour"
      | "refuseFavour"
      | "acceptFavour"
      | "declineFavour";
  }
>;

// --- Character helpers -------------------------------------------------------------------

/** Set wounds; dying ends Losing It (D20). */
export function withWounds(c: Character, wounds: WoundBoxes): Character {
  const next = { ...c, wounds };
  return wounds.dead ? dropLosingIt(next) : next;
}

/** Set Moxie, clamped to 0–8 (D20); getting back to 1+ ends Losing It (D20). */
export function withMoxie(c: Character, moxie: number): Character {
  const next = { ...c, moxie: Math.min(MAX_MOXIE, Math.max(0, moxie)) };
  return next.moxie >= 1 ? dropLosingIt(next) : next;
}

export function withStars(c: Character, stars: number): Character {
  return { ...c, treasonStars: Math.min(MAX_STARS, Math.max(0, stars)) };
}

function dropLosingIt(c: Character): Character {
  if (c.losingIt === undefined) return c;
  const { losingIt: _gone, ...rest } = c;
  void _gone;
  return rest;
}

const woundName = (w: Wound) => w.charAt(0).toUpperCase() + w.slice(1);

function describeWounds(before: WoundBoxes, after: WoundBoxes): string {
  const added = WOUNDS.filter((w) => after[w] && !before[w]).map(woundName);
  const removed = WOUNDS.filter((w) => before[w] && !after[w]).map(woundName);
  const parts = [added.length > 0 ? `+${added.join(", ")}` : "", removed.length > 0 ? `healed ${removed.join(", ")}` : ""];
  return parts.filter(Boolean).join("; ") || "no change";
}

/**
 * What a resolved roll does to its target (pp. 34, 40): an attack that meets the DIFF
 * wounds by margin; a heal that meets it erases 1 + margin wounds. Failures do nothing
 * here (a failed combat roll's wound is the GM's call, p33).
 */
export function applyRollEffect(state: GameState, roll: RollSession): { state: GameState; log: CharacterLog[] } {
  const o = roll.outcome;
  const target = roll.targetId !== undefined ? state.characters[roll.targetId] : undefined;
  if (!o?.succeeded || !target || roll.effect === "none") return { state, log: [] };
  const attacker = state.characters[roll.characterId]?.name ?? "someone";
  const after =
    roll.effect === "attack" ? applySpecificWound(target.wounds, woundForMargin(o.margin)) : healWounds(target.wounds, 1 + o.margin);
  const reason = `${roll.effect === "attack" ? "hit by" : "patched up by"} ${attacker} (roll #${String(roll.id)}): ${describeWounds(target.wounds, after)}`;
  return {
    state: put(state, withWounds(target, after)),
    log: [{ characterId: target.id, name: target.name, reason }],
  };
}

function put(state: GameState, c: Character): GameState {
  return { ...state, characters: { ...state.characters, [c.id]: c } };
}

function ownerAudience(c: Character): Audience {
  return c.owner !== undefined ? { kind: "players", playerIds: [c.owner] } : { kind: "gm" };
}

function plays(by: Issuer, c: Character): boolean {
  return by.kind === "gm" || (by.kind === "player" && c.owner === by.playerId);
}

const text = (v: unknown, max: number, what: string): string | undefined =>
  typeof v !== "string" || v.trim() === "" ? `${what} must not be empty` : v.length > max ? `${what} must be at most ${String(max)} characters` : undefined;

const int = (v: unknown, min: number, max: number): v is number => Number.isInteger(v) && (v as number) >= min && (v as number) <= max;

// --- Actions ---------------------------------------------------------------------------------

export function applyConsequence(state: GameState, action: ConsequenceAction): ConsequenceStep | string {
  const gm = action.by.kind === "gm";
  const done = (s: GameState, log: CharacterLog[] = [], content: ContentEventBody[] = []): ConsequenceStep => ({ state: s, log, content });
  const character = (id: CharacterId): Character | string => state.characters[id] ?? `no character ${id}`;
  const reasonOf = (r: string | undefined, fallback: string) => (r !== undefined && r.trim() !== "" ? `${fallback}: ${r.trim()}` : fallback);
  const gmOnly = (what: string) => (gm ? undefined : `only the GM can ${what}`);
  if ("reason" in action && action.reason !== undefined && action.reason.length > 300) return "reason must be at most 300 characters";

  switch (action.type) {
    case "applyWound": {
      const bad = gmOnly("wound characters");
      if (bad) return bad;
      const c = character(action.characterId);
      if (typeof c === "string") return c;
      if (action.wound !== "generic" && !WOUNDS.includes(action.wound)) return "invalid wound";
      const after = action.wound === "generic" ? applyGenericWound(c.wounds) : applySpecificWound(c.wounds, action.wound);
      const label = action.wound === "generic" ? "generic wound" : `${woundName(action.wound)} wound`;
      return done(put(state, withWounds(c, after)), [{ characterId: c.id, name: c.name, reason: reasonOf(action.reason, `${label}: ${describeWounds(c.wounds, after)}`) }]);
    }
    case "healWounds": {
      const bad = gmOnly("heal characters");
      if (bad) return bad;
      const c = character(action.characterId);
      if (typeof c === "string") return c;
      if (!int(action.count, 1, 3)) return "heal 1–3 wounds";
      const after = healWounds(c.wounds, action.count);
      return done(put(state, withWounds(c, after)), [{ characterId: c.id, name: c.name, reason: reasonOf(action.reason, describeWounds(c.wounds, after)) }]);
    }
    case "adjustMoxie": {
      const bad = gmOnly("award or take Moxie");
      if (bad) return bad;
      const c = character(action.characterId);
      if (typeof c === "string") return c;
      if (!int(action.delta, -MAX_MOXIE, MAX_MOXIE) || action.delta === 0) return "Moxie change must be a non-zero integer, ±8 at most";
      const next = withMoxie(c, c.moxie + action.delta);
      const ended = c.losingIt !== undefined && next.losingIt === undefined ? " (stops Losing It)" : "";
      const capped = c.moxie + action.delta > MAX_MOXIE ? " (capped at 8)" : "";
      const reason = `Moxie ${action.delta > 0 ? "+" : ""}${String(action.delta)} → ${String(next.moxie)}${capped}${ended}`;
      return done(put(state, next), [{ characterId: c.id, name: c.name, reason: reasonOf(action.reason, reason) }]);
    }
    case "startLosingIt": {
      const bad = gmOnly("say who is Losing It");
      if (bad) return bad;
      const c = character(action.characterId);
      if (typeof c === "string") return c;
      if (c.moxie !== 0) return `${c.name} still has Moxie; Losing It starts at 0`;
      if (c.wounds.dead) return `${c.name} is dead`;
      if (![...c.buttons.violence, ...c.buttons.treason].includes(action.button)) return `pick one of ${c.name}'s buttons`;
      return done(put(state, { ...c, losingIt: action.button }), [{ characterId: c.id, name: c.name, reason: `Losing It: ${action.button}` }]);
    }
    case "adjustXp": {
      const bad = gmOnly("change XP Points");
      if (bad) return bad;
      const c = character(action.characterId);
      if (typeof c === "string") return c;
      if (!int(action.delta, -1_000_000, 1_000_000) || action.delta === 0) return "XP change must be a non-zero integer";
      const xp = Math.max(-1_000_000, Math.min(1_000_000, c.xp + action.delta));
      return done(put(state, { ...c, xp }), [{ characterId: c.id, name: c.name, reason: reasonOf(action.reason, `XP ${action.delta > 0 ? "+" : ""}${String(action.delta)} → ${String(xp)}`) }]);
    }
    case "adjustTreason": {
      const bad = gmOnly("give or remove Treason Stars");
      if (bad) return bad;
      const c = character(action.characterId);
      if (typeof c === "string") return c;
      if (!int(action.delta, -MAX_STARS, MAX_STARS) || action.delta === 0) return "star change must be a non-zero integer, ±5 at most";
      const next = withStars(c, c.treasonStars + action.delta);
      return done(put(state, next), [{ characterId: c.id, name: c.name, reason: reasonOf(action.reason, `Treason Stars → ${String(next.treasonStars)} (${FLAGS[next.treasonStars] ?? ""})`) }]);
    }
    case "applyCorrection":
      return applyCorrection(state, action);
    case "newClone": {
      const bad = gmOnly("decant a new clone");
      if (bad) return bad;
      const c = character(action.characterId);
      if (typeof c === "string") return c;
      if (!c.wounds.dead) return `${c.name} is not dead`;
      if (c.clonesRemaining < 1) return `${c.name} is dead-dead: no clones remain`;
      if (state.rolls.some((r) => r.characterId === c.id)) return `${c.name} has a roll in progress; cancel it first`;
      // p35, D20: identity +1, pool −1, 4 Moxie, wounds and flags cleared; the rest carries over.
      const next: Character = dropLosingIt({
        ...c,
        cloneNumber: c.cloneNumber + 1,
        clonesRemaining: c.clonesRemaining - 1,
        moxie: NEW_CLONE_MOXIE,
        wounds: { hurt: false, injured: false, maimed: false, dead: false },
        treasonStars: 0,
      });
      return done(put(state, next), [{ characterId: c.id, name: c.name, reason: `new clone #${String(next.cloneNumber)} decanted (${String(next.clonesRemaining)} left)` }]);
    }
    case "accuse": {
      const accuser = character(action.accuserId);
      if (typeof accuser === "string") return accuser;
      const accused = character(action.accusedId);
      if (typeof accused === "string") return accused;
      if (!plays(action.by, accuser)) return `you do not play ${accuser.name}`;
      if (accuser.id === accused.id) return "accusing yourself is a cry for help, not an accusation";
      const bad = text(action.charge, 300, "charge") ?? (action.evidence !== undefined && action.evidence.length > 1000 ? "evidence is too long" : undefined);
      if (bad) return bad;
      const step = clearanceIndex(accused.clearance) - clearanceIndex(accuser.clearance);
      if (step > 0) return "Treason Stars cannot be given to higher clearance citizens (p46)";
      const evidence = action.evidence?.trim();
      const accusation: Accusation = {
        id: state.nextRequestId,
        accuserId: accuser.id,
        accusedId: accused.id,
        charge: action.charge.trim(),
        ...(evidence !== undefined && evidence !== "" && { evidence }),
        private: action.private === true,
        sameClearance: step === 0,
      };
      const s: GameState = { ...state, accusations: [...state.accusations, accusation], nextRequestId: state.nextRequestId + 1 };
      return done(s, [], [accusationEvent(action.by, "made", accusation, accuser)]);
    }
    case "resolveAccusation": {
      const bad = gmOnly("rule on accusations");
      if (bad) return bad;
      const a = state.accusations.find((x) => x.id === action.accusationId);
      if (!a) return `no open accusation ${String(action.accusationId)}`;
      const stars = action.stars ?? 1;
      if (!int(stars, 1, MAX_STARS)) return "stars must be 1–5";
      let s: GameState = { ...state, accusations: state.accusations.filter((x) => x.id !== a.id) };
      const log: CharacterLog[] = [];
      const star = (id: CharacterId, why: string) => {
        const c = s.characters[id];
        if (!c) return;
        const next = withStars(c, c.treasonStars + stars);
        s = put(s, next);
        log.push({ characterId: c.id, name: c.name, reason: `${why}: Treason Stars → ${String(next.treasonStars)}` });
      };
      if (action.verdict === "upheld") star(a.accusedId, `accusation #${String(a.id)} upheld`);
      else if (action.verdict === "backfired") star(a.accuserId, `accusation #${String(a.id)} backfired`);
      else if (action.verdict !== "dismissed") return "verdict must be upheld, backfired or dismissed";
      const accuser = state.characters[a.accuserId];
      const content = accuser ? [accusationEvent(action.by, action.verdict, a, accuser)] : [];
      return done(s, log, content);
    }
    case "usePower": {
      const c = character(action.characterId);
      if (typeof c === "string") return c;
      if (!plays(action.by, c)) return `you do not play ${c.name}`;
      const power = c.secret.mutantPower;
      if (power === undefined || power.trim() === "") return `${c.name} has no mutant power`;
      const bad = text(action.target, 200, "target") ?? text(action.cover, 300, "cover action");
      if (bad) return bad;
      if (!int(action.moxie, 1, 5)) return "spend 1–5 Moxie on a power (p42)";
      if (action.moxie > c.moxie) return `${c.name} has only ${String(c.moxie)} Moxie`;
      const use: PowerUse = { id: state.nextRequestId, characterId: c.id, power, target: action.target.trim(), moxie: action.moxie, cover: action.cover.trim() };
      const s = put({ ...state, powerUses: [...state.powerUses, use], nextRequestId: state.nextRequestId + 1 }, withMoxie(c, c.moxie - action.moxie));
      return done(s, [{ characterId: c.id, name: c.name, reason: `mutant power note: ${String(action.moxie)} Moxie spent` }], [
        { type: "powerUpdated", by: action.by, audience: ownerAudience(c), change: "used", use },
      ]);
    }
    case "closePower": {
      const bad = gmOnly("close a power use");
      if (bad) return bad;
      const use = state.powerUses.find((u) => u.id === action.powerUseId);
      if (!use) return `no open power use ${String(action.powerUseId)}`;
      if (action.note !== undefined && action.note.length > 500) return "note must be at most 500 characters";
      const c = state.characters[use.characterId];
      const note = action.note?.trim();
      const s = { ...state, powerUses: state.powerUses.filter((u) => u.id !== use.id) };
      return done(s, [], c ? [{ type: "powerUpdated", by: action.by, audience: ownerAudience(c), change: "closed", use, ...(note !== undefined && note !== "" && { note }) }] : []);
    }
    case "requestFavour": {
      const c = character(action.characterId);
      if (typeof c === "string") return c;
      if (!plays(action.by, c)) return `you do not play ${c.name}`;
      if (action.source !== "serviceGroup" && action.source !== "secretSociety") return "ask your service group or secret society";
      const bad = text(action.request, 300, "request");
      if (bad) return bad;
      if (action.typicalCost !== undefined && !int(action.typicalCost, 1, 5)) return "a typical cost is 1–5 Moxie";
      const favour: FavourRequest = { id: state.nextRequestId, characterId: c.id, source: action.source, request: action.request.trim(), phase: "requested", ...(action.typicalCost !== undefined && { typicalCost: action.typicalCost }) };
      return done({ ...state, favours: [...state.favours, favour], nextRequestId: state.nextRequestId + 1 }, [], [favourEvent(action.by, "requested", favour, c)]);
    }
    case "priceFavour":
    case "refuseFavour":
    case "acceptFavour":
    case "declineFavour": {
      const f = state.favours.find((x) => x.id === action.favourId);
      if (!f) return `no open favour request ${String(action.favourId)}`;
      const c = state.characters[f.characterId];
      if (!c) return "that character no longer exists";
      const others = state.favours.filter((x) => x.id !== f.id);
      if (action.type === "priceFavour") {
        const bad2 = gmOnly("price favours");
        if (bad2) return bad2;
        if (!int(action.cost, 1, 5)) return "favours cost 1–5 Moxie";
        const priced: FavourRequest = { ...f, phase: "priced", cost: action.cost };
        return done({ ...state, favours: [...others, priced] }, [], [favourEvent(action.by, "priced", priced, c)]);
      }
      if (action.type === "refuseFavour") {
        const bad2 = gmOnly("refuse favours");
        if (bad2) return bad2;
        const reason = action.reason?.trim();
        return done({ ...state, favours: others }, [], [favourEvent(action.by, "refused", f, c, reason)]);
      }
      if (!plays(action.by, c)) return `you do not play ${c.name}`;
      if (f.phase !== "priced" || f.cost === undefined) return "the GM has not named a price yet";
      if (action.type === "declineFavour") return done({ ...state, favours: others }, [], [favourEvent(action.by, "declined", f, c)]);
      if (f.cost > c.moxie) return `${c.name} has only ${String(c.moxie)} Moxie`;
      const paid = withMoxie({ ...c, secret: { ...c.secret, favours: [...c.secret.favours, f.request] } }, c.moxie - f.cost);
      return done(put({ ...state, favours: others }, paid), [{ characterId: c.id, name: c.name, reason: `favour granted for ${String(f.cost)} Moxie` }], [
        favourEvent(action.by, "accepted", f, c),
      ]);
    }
  }
}

function accusationEvent(by: Issuer, change: "made" | "upheld" | "backfired" | "dismissed", accusation: Accusation, accuser: Character): ContentEventBody {
  const audience: Audience = accusation.private ? ownerAudience(accuser) : { kind: "all" };
  return { type: "accusationUpdated", by, audience, change, accusation };
}

function favourEvent(
  by: Issuer,
  change: "requested" | "priced" | "refused" | "accepted" | "declined",
  favour: FavourRequest,
  c: Character,
  reason?: string,
): ContentEventBody {
  return { type: "favourUpdated", by, audience: ownerAudience(c), change, favour, ...(reason !== undefined && reason !== "" && { reason }) };
}

function applyCorrection(state: GameState, action: Extract<ConsequenceAction, { type: "applyCorrection" }>): ConsequenceStep | string {
  if (action.by.kind !== "gm") return "only the GM hands out corrections";
  const c = state.characters[action.characterId];
  if (!c) return `no character ${action.characterId}`;
  if (action.note !== undefined && action.note.length > 300) return "note must be at most 300 characters";
  let next: Character;
  let what: string;
  // p46. Corrections never remove flags.
  switch (action.correction) {
    case "execution":
      next = withWounds(c, { ...c.wounds, dead: true });
      what = "summary execution";
      break;
    case "warning": {
      next = withWounds(withStars(c, c.treasonStars + 1), applySpecificWound(c.wounds, "hurt"));
      what = "verbal warning: +1 flag and a Hurt wound";
      break;
    }
    case "throttling":
      next = { ...c, throttled: (c.throttled ?? 0) + 1 };
      what = `Coretech throttling: acts ${String(next.throttled)} group(s) lower`;
      break;
    case "fine": {
      if (!int(action.amount, 1, 1_000_000)) return "a fine needs an XP amount";
      next = { ...c, xp: Math.max(-1_000_000, c.xp - action.amount) };
      what = `XP fine of ${String(action.amount)}`;
      break;
    }
    case "prescription":
      next = c;
      what = "mandatory prescription";
      break;
    case "publicHating": {
      const button = action.button?.trim() ?? "";
      if (button === "" || button.length > 500) return "public hating adds a Violence button: name it";
      next = { ...c, buttons: { ...c.buttons, violence: [...c.buttons.violence, button] } };
      what = `public hating: new Violence button "${button}"`;
      break;
    }
    case "brainscrub":
      next = {
        ...c,
        stats: Object.fromEntries(STATS.map((s) => [s, s === "brains" ? 0 : Math.max(RATING_MIN, c.stats[s] - 1)])) as Character["stats"],
      };
      what = "brainscrub: Brains 0, other Stats −1";
      break;
    case "deletion":
      next = { ...c, clonesRemaining: 0 };
      what = "deletion: no clones remain; dead-dead when this one dies";
      break;
    default:
      return "unknown correction";
  }
  const note = action.note?.trim();
  return { state: put(state, next), content: [], log: [{ characterId: c.id, name: c.name, reason: note ? `${what} (${note})` : what }] };
}

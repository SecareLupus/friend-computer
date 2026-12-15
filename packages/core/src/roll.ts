import {
  SKILLS,
  STATS,
  woundPenalty,
  type Character,
  type CharacterId,
  type GearItem,
  type Skill,
  type Stat,
} from "./character.js";
import { MAX_NODE } from "./node.js";
import { armourAgainst } from "./wounds.js";
import { RngCursor } from "./rng.js";
import type { GameState } from "./state.js";
import type { Action, Issuer } from "./types.js";

/**
 * A negotiated roll (D17, D20). One session per roll:
 *
 *   requested ─accept──────────────► agreed ─declareGear─► (dice rolled)
 *       └─counter─► countered ─answer─┘                      │
 *                                     open roll: moxie ◄──────┤
 *                    secret roll: awaitingOutcome ─tellOutcome─► moxie
 *   moxie ─closeMoxie─► resolved          any unfinished phase ─cancel─► cancelled
 *
 * Every step is an action, so the exchange is in the log and replays exactly.
 */

export type RollId = number;
/** attack: success wounds the target (p34). heal: success heals the target (pp. 34, 40). */
export type RollEffect = "none" | "attack" | "heal";
export type RollPhase = "requested" | "countered" | "agreed" | "awaitingOutcome" | "moxie" | "resolved" | "cancelled";

export interface RollTerms {
  readonly stat: Stat;
  readonly skill: Skill;
  /** The GM rolls and reveals only what the character would know (D17). */
  readonly secret: boolean;
}

export interface RollCounter extends RollTerms {
  readonly reason: string;
}

export interface MoxieSpend {
  readonly characterId: CharacterId;
  /**
   * Moxie committed, all of it spent (D20 ruling): one flip per point, but flips beyond the
   * dice available are wasted. Blind spenders pay for overshooting; this never reveals how
   * many dice could flip.
   */
  readonly spent: number;
  readonly direction: "help" | "hinder";
}

export interface RolledDice {
  /** Signed NODE: Stat + Skill + gear − wound penalty − situational penalty. */
  readonly node: number;
  /** NODE dice, then the Computer die last. */
  readonly faces: readonly number[];
  /** Per die: flipped an odd number of times (success ↔ failure). */
  readonly flipped: readonly boolean[];
  readonly treasonStars: number;
  readonly attentionThreshold: number;
  /** Fixed at the roll: flipping never creates or cancels attention. */
  readonly computerAttention: boolean;
}

export interface RollOutcome {
  /** Successes from the dice after flips (negative NODE rules applied). */
  readonly diceSuccesses: number;
  /** After success modifiers and armour, floored at 0. */
  readonly net: number;
  readonly succeeded: boolean;
  /** net − difficulty; negative is the shortfall (one consequence each, p28). */
  readonly margin: number;
}

export interface RollSession {
  readonly id: RollId;
  readonly characterId: CharacterId;
  /** What the character is trying to do, in the GM's words. */
  readonly action: string;
  readonly terms: RollTerms;
  readonly counter?: RollCounter;
  readonly difficulty: number;
  readonly difficultyHidden: boolean;
  /** Troubleshooter on the receiving end (attack), for Moxie order (D20). */
  readonly targetId?: CharacterId;
  /** A non-character target (an NPC), by name. No Moxie, no automatic damage. */
  readonly targetNpc?: string;
  /** What success does to the target when the roll resolves (Phase C). */
  readonly effect: RollEffect;
  /** Armour Level declared against this roll (removes successes, D20). */
  readonly armour: number;
  /** Armour is worked out from the target's gear when the attacker declares weapons. */
  readonly armourAuto: boolean;
  /** Initiative bump taken this round (p32): −1 NODE per clearance step. */
  readonly bump: number;
  /** Declared +/- successes (D20 step 2). */
  readonly successModifier: number;
  /** Situational NODE penalty (D20: allowed on any roll). */
  readonly situational: number;
  readonly phase: RollPhase;
  readonly gearIds: readonly string[];
  readonly dice?: RolledDice;
  /** Secret rolls: what the GM told the player (D17). */
  readonly perceived?: "success" | "failure";
  readonly spends: readonly MoxieSpend[];
  /** Characters who spend in turn first (roller, then target). Then anyone. */
  readonly moxieOrder: readonly CharacterId[];
  readonly moxieTurn: number;
  readonly outcome?: RollOutcome;
}

/** What players may see of a roll. Hidden DIFF and secret dice are removed. */
export interface RollView {
  readonly id: RollId;
  readonly characterId: CharacterId;
  readonly action: string;
  readonly terms: RollTerms;
  readonly counter?: RollCounter;
  readonly difficulty?: number;
  readonly targetId?: CharacterId;
  readonly targetNpc?: string;
  readonly effect: RollEffect;
  readonly phase: RollPhase;
  readonly dice?: RolledDice;
  readonly perceived?: "success" | "failure";
  readonly spends: readonly MoxieSpend[];
  readonly moxieOrder: readonly CharacterId[];
  readonly moxieTurn: number;
  readonly outcome?: Partial<RollOutcome>;
}

export const MAX_DIFFICULTY = 10;
export const MAX_FLIP = 5;

// ---------------------------------------------------------------------------
// Pure rules

/** NODE for a roll (p27, p137): Stat + Skill + gear Levels − worst wound − situational. */
export function rollNode(c: Character, terms: RollTerms, gear: readonly GearItem[], situational: number): number {
  const gearLevels = gear.reduce((sum, g) => sum + g.level, 0);
  return c.stats[terms.stat] + c.skills[terms.skill] + gearLevels - woundPenalty(c.wounds) - situational;
}

/** Whether each die currently counts as a success: 5–6 on any die (p27), inverted if flipped. */
export function dieSuccesses(dice: RolledDice): boolean[] {
  return dice.faces.map((f, i) => (f >= 5) !== dice.flipped[i]);
}

/** Successes from the dice. Negative NODE: each failure cancels a success, floor 0 (p27). */
export function diceSuccesses(dice: RolledDice): number {
  const hits = dieSuccesses(dice).filter(Boolean).length;
  return dice.node >= 0 ? hits : Math.max(0, hits - (dice.faces.length - hits));
}

export function outcomeOf(roll: Pick<RollSession, "difficulty" | "armour" | "successModifier">, dice: RolledDice): RollOutcome {
  const fromDice = diceSuccesses(dice);
  const net = Math.max(0, fromDice + roll.successModifier - roll.armour);
  return { diceSuccesses: fromDice, net, succeeded: net >= roll.difficulty, margin: net - roll.difficulty };
}

/**
 * Flip up to `count` dice in one direction. Help flips failing dice to successes,
 * hinder the reverse; NODE dice first, the Computer die last. Returns the new dice
 * and how many were actually flipped (and so paid for).
 */
export function flipDice(dice: RolledDice, count: number, direction: "help" | "hinder"): { dice: RolledDice; flipped: number } {
  const ok = dieSuccesses(dice);
  const flipped = [...dice.flipped];
  let n = 0;
  for (let i = 0; i < ok.length && n < count; i++) {
    if (ok[i] === (direction === "hinder")) {
      flipped[i] = !flipped[i];
      n++;
    }
  }
  return { dice: { ...dice, flipped }, flipped: n };
}

/** Player-safe view of a roll (D17): hidden DIFF removed; secret rolls show no dice or margin. */
export function redactRoll(roll: RollSession): RollView {
  const view: RollView = {
    id: roll.id,
    characterId: roll.characterId,
    action: roll.action,
    terms: roll.terms,
    phase: roll.phase,
    spends: roll.spends,
    moxieOrder: roll.moxieOrder,
    moxieTurn: roll.moxieTurn,
    effect: roll.effect,
    ...(roll.targetNpc !== undefined && { targetNpc: roll.targetNpc }),
    ...(roll.counter !== undefined && { counter: roll.counter }),
    ...(!roll.difficultyHidden && { difficulty: roll.difficulty }),
    ...(roll.targetId !== undefined && { targetId: roll.targetId }),
    ...(roll.perceived !== undefined && { perceived: roll.perceived }),
  };
  if (roll.terms.secret) return view;
  const outcome = roll.outcome && (roll.difficultyHidden ? { diceSuccesses: roll.outcome.diceSuccesses, net: roll.outcome.net } : roll.outcome);
  return { ...view, ...(roll.dice !== undefined && { dice: roll.dice }), ...(outcome !== undefined && { outcome }) };
}

// ---------------------------------------------------------------------------
// Actions

export type RollAction = Extract<
  Action,
  {
    type:
      | "requestRoll"
      | "acceptRoll"
      | "counterRoll"
      | "answerCounter"
      | "adjustRoll"
      | "declareGear"
      | "tellOutcome"
      | "spendMoxie"
      | "passMoxie"
      | "closeMoxie"
      | "cancelRoll";
  }
>;

/** Which step changed a roll; carried on `rollUpdated` events. */
export type RollChange = RollAction["type"];

/** A roll action applied: new state and the roll as it now stands (or as it ended). */
export interface RollStep {
  readonly state: GameState;
  readonly roll: RollSession;
}

const MAX_ACTION_TEXT = 300;

export function applyRollAction(state: GameState, action: RollAction): RollStep | string {
  if (action.type === "requestRoll") return requestRoll(state, action);

  const roll = state.rolls.find((r) => r.id === action.rollId);
  if (!roll) return `no roll in progress with id ${String(action.rollId)}`;
  const character = state.characters[roll.characterId];
  if (!character) return "the rolling character no longer exists";
  const gm = action.by.kind === "gm";
  const isRoller = gm || ownedBy(character, action.by);
  const phase = (...allowed: RollPhase[]) =>
    allowed.includes(roll.phase) ? undefined : `roll ${String(roll.id)} is ${roll.phase}, not ${allowed.join(" or ")}`;

  switch (action.type) {
    case "acceptRoll": {
      if (!isRoller) return "only the rolling player or the GM can accept";
      return phase("requested") ?? update(state, { ...roll, phase: "agreed" });
    }
    case "counterRoll": {
      if (!isRoller) return "only the rolling player can propose a different roll";
      const bad = phase("requested") ?? checkTerms(action) ?? checkText(action.reason, "reason");
      if (bad) return bad;
      const counter: RollCounter = { stat: action.stat, skill: action.skill, secret: action.secret, reason: action.reason.trim() };
      return update(state, { ...roll, phase: "countered", counter });
    }
    case "answerCounter": {
      if (!gm) return "only the GM can answer a counter-proposal";
      const bad = phase("countered") ?? (action.difficulty !== undefined ? checkDifficulty(action.difficulty) : undefined);
      if (bad) return bad;
      const c = roll.counter;
      const terms: RollTerms = action.accept && c ? { stat: c.stat, skill: c.skill, secret: c.secret } : roll.terms;
      return update(state, { ...roll, phase: "agreed", terms, difficulty: action.difficulty ?? roll.difficulty });
    }
    case "adjustRoll": {
      if (!gm) return "only the GM can adjust a roll";
      const bad = phase("requested", "countered", "agreed") ?? checkModifiers(action) ?? (action.terms ? checkTerms(action.terms) : undefined);
      if (bad) return bad;
      return update(state, {
        ...roll,
        ...(action.terms !== undefined && { terms: action.terms }),
        ...(action.difficulty !== undefined && { difficulty: action.difficulty }),
        ...(action.difficultyHidden !== undefined && { difficultyHidden: action.difficultyHidden }),
        ...(action.armour !== undefined && { armour: action.armour, armourAuto: false }),
        ...(action.successModifier !== undefined && { successModifier: action.successModifier }),
        ...(action.situational !== undefined && { situational: action.situational }),
      });
    }
    case "declareGear": {
      if (!isRoller) return "only the rolling player can declare gear";
      const bad = phase("agreed");
      if (bad) return bad;
      const ids = [...new Set(action.gearIds)];
      const owned = [...character.gear, ...character.secret.treasonousGear];
      const gear: GearItem[] = [];
      for (const id of ids) {
        const item = owned.find((g) => g.id === id);
        if (!item) return `${character.name} has no item ${id}`;
        if (item.kind === "armour") return `${item.name} is armour; it protects, it adds no dice`;
        gear.push(item);
      }
      const node = rollNode(character, roll.terms, gear, roll.situational + roll.bump);
      const target = roll.targetId !== undefined ? state.characters[roll.targetId] : undefined;
      const armour = roll.armourAuto && target ? armourAgainst(target.gear, gear.filter((g) => g.kind === "weapon")) : roll.armour;
      if (Math.abs(node) > MAX_NODE) return `NODE ${String(node)} is out of range`;
      const rng = new RngCursor(state.rng);
      const faces = [...Array.from({ length: Math.abs(node) }, () => rng.die(6)), rng.die(6)];
      const attentionThreshold = 6 - character.treasonStars;
      const dice: RolledDice = {
        node,
        faces,
        flipped: faces.map(() => false),
        treasonStars: character.treasonStars,
        attentionThreshold,
        computerAttention: (faces.at(-1) ?? 0) >= attentionThreshold,
      };
      const armoured = { ...roll, armour };
      const next: RollSession = {
        ...armoured,
        gearIds: ids,
        dice,
        outcome: outcomeOf(armoured, dice),
        phase: roll.terms.secret ? "awaitingOutcome" : "moxie",
      };
      return update({ ...state, rng: rng.state }, next);
    }
    case "tellOutcome": {
      if (!gm) return "only the GM can tell a player how a secret roll went";
      return phase("awaitingOutcome") ?? update(state, { ...roll, phase: "moxie", perceived: action.outcome });
    }
    case "spendMoxie":
    case "passMoxie": {
      const bad = phase("moxie");
      if (bad) return bad;
      const spender = state.characters[action.characterId];
      if (!spender) return `no character ${action.characterId}`;
      if (!gm && !ownedBy(spender, action.by)) return `you do not play ${spender.name}`;
      const inTurn = roll.moxieTurn < roll.moxieOrder.length;
      if (inTurn && roll.moxieOrder[roll.moxieTurn] !== action.characterId) {
        const waiting = state.characters[roll.moxieOrder[roll.moxieTurn] ?? ""]?.name ?? "someone else";
        return `it is ${waiting}'s turn to spend Moxie`;
      }
      const moxieTurn = inTurn ? roll.moxieTurn + 1 : roll.moxieTurn;
      if (action.type === "passMoxie") {
        if (!inTurn) return "nothing to pass: Moxie is open to anyone until the GM closes it";
        return update(state, { ...roll, moxieTurn });
      }
      if (!Number.isInteger(action.count) || action.count < 1 || action.count > MAX_FLIP) {
        return `spend 1–${String(MAX_FLIP)} Moxie`;
      }
      if (action.count > spender.moxie) return `${spender.name} has only ${String(spender.moxie)} Moxie`;
      if (!roll.dice) return "no dice to flip";
      const { dice } = flipDice(roll.dice, action.count, action.direction);
      const spend: MoxieSpend = { characterId: spender.id, spent: action.count, direction: action.direction };
      const next: RollSession = { ...roll, dice, outcome: outcomeOf(roll, dice), spends: [...roll.spends, spend], moxieTurn };
      const characters = { ...state.characters, [spender.id]: { ...spender, moxie: spender.moxie - action.count } };
      return update({ ...state, characters }, next);
    }
    case "closeMoxie": {
      if (!gm) return "only the GM can close the Moxie window";
      const bad = phase("moxie");
      if (bad) return bad;
      return finish(state, { ...roll, phase: "resolved" });
    }
    case "cancelRoll": {
      if (!gm) return "only the GM can cancel a roll";
      return phase("requested", "countered", "agreed", "awaitingOutcome", "moxie") ?? finish(state, { ...roll, phase: "cancelled" });
    }
  }
}

function requestRoll(state: GameState, action: Extract<RollAction, { type: "requestRoll" }>): RollStep | string {
  if (action.by.kind !== "gm") return "only the GM can request a roll";
  const character = state.characters[action.characterId];
  if (!character) return `no character ${action.characterId}`;
  const bad = checkTerms(action) ?? checkText(action.action, "action") ?? checkDifficulty(action.difficulty) ?? checkModifiers(action);
  if (bad) return bad;
  if (state.rolls.some((r) => r.characterId === character.id)) return `${character.name} already has a roll in progress`;
  let targetId: CharacterId | undefined;
  if (action.targetId !== undefined) {
    if (!state.characters[action.targetId]) return `no character ${action.targetId}`;
    if (action.targetId === character.id && action.effect !== "heal") return "a character cannot target themself";
    targetId = action.targetId;
  }
  const targetNpc = action.targetNpc?.trim();
  if (targetNpc !== undefined && (targetNpc === "" || targetNpc.length > 80)) return "NPC target must be 1–80 characters";
  if (targetNpc !== undefined && targetId !== undefined) return "target a character or an NPC, not both";
  const effect = action.effect ?? "none";
  if (effect !== "none" && effect !== "attack" && effect !== "heal") return "invalid effect";
  if (effect === "heal" && targetId === undefined) return "a heal needs a character to heal";
  if (effect === "attack" && targetId === undefined && targetNpc === undefined) return "an attack needs a target";
  const combatant = state.combat?.combatants.find((x) => x.characterId === character.id);
  const roll: RollSession = {
    id: state.nextRollId,
    characterId: character.id,
    action: action.action.trim(),
    terms: { stat: action.stat, skill: action.skill, secret: action.secret },
    difficulty: action.difficulty,
    difficultyHidden: action.difficultyHidden ?? false,
    ...(targetId !== undefined && { targetId }),
    ...(targetNpc !== undefined && { targetNpc }),
    effect,
    armour: action.armour ?? 0,
    armourAuto: action.armour === undefined && effect === "attack" && targetId !== undefined,
    bump: combatant?.bump ?? 0,
    successModifier: action.successModifier ?? 0,
    situational: action.situational ?? 0,
    phase: "requested",
    gearIds: [],
    spends: [],
    moxieOrder: targetId !== undefined && targetId !== character.id ? [character.id, targetId] : [character.id],
    moxieTurn: 0,
  };
  return { state: { ...state, rolls: [...state.rolls, roll], nextRollId: roll.id + 1 }, roll };
}

function update(state: GameState, roll: RollSession): RollStep {
  return { state: { ...state, rolls: state.rolls.map((r) => (r.id === roll.id ? roll : r)) }, roll };
}

function finish(state: GameState, roll: RollSession): RollStep {
  return { state: { ...state, rolls: state.rolls.filter((r) => r.id !== roll.id) }, roll };
}

function ownedBy(c: Character, by: Issuer): boolean {
  return by.kind === "player" && c.owner === by.playerId;
}

function checkTerms(t: { stat: unknown; skill: unknown; secret: unknown }): string | undefined {
  if (!(STATS as readonly unknown[]).includes(t.stat)) return "invalid Stat";
  if (!(SKILLS as readonly unknown[]).includes(t.skill)) return "invalid Skill";
  if (typeof t.secret !== "boolean") return "secret must be true or false";
  // Any Stat may pair with any Skill: the GM picks the combination (p27).
  return undefined;
}

function checkText(text: unknown, what: string): string | undefined {
  if (typeof text !== "string" || text.trim() === "") return `${what} must not be empty`;
  if (text.length > MAX_ACTION_TEXT) return `${what} must be at most ${String(MAX_ACTION_TEXT)} characters`;
  return undefined;
}

function checkDifficulty(d: unknown): string | undefined {
  return Number.isInteger(d) && (d as number) >= 1 && (d as number) <= MAX_DIFFICULTY
    ? undefined
    : `difficulty must be an integer in [1, ${String(MAX_DIFFICULTY)}]`;
}

function checkModifiers(m: { armour?: unknown; successModifier?: unknown; situational?: unknown }): string | undefined {
  const int = (v: unknown, min: number, max: number) => v === undefined || (Number.isInteger(v) && (v as number) >= min && (v as number) <= max);
  if (!int(m.armour, 0, 10)) return "armour must be an integer in [0, 10]";
  if (!int(m.successModifier, -10, 10)) return "successModifier must be an integer in [-10, 10]";
  if (!int(m.situational, 0, 10)) return "situational penalty must be an integer in [0, 10]";
  return undefined;
}

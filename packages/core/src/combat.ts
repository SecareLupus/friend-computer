import { CLEARANCES, clearanceIndex, type Character, type CharacterId, type Clearance } from "./character.js";
import type { GameState } from "./state.js";
import type { Action } from "./types.js";

/**
 * Combat (pp. 32–33, 137). No positioning or movement: just who acts when.
 * - Initiative groups by clearance, highest first; one group acts simultaneously.
 * - Within a group, the GM's table order starting from `startIndex`, which moves one
 *   seat clockwise each round.
 * - A bump moves a combatant up one group per step (max 5) for −1 NODE per step on that
 *   round's roll. Coretech throttling moves them down (p46).
 * - After a Computer symbol on a combat roll, the Computer acts first next round.
 */

export const MAX_BUMP = 5;

export interface Combatant {
  readonly id: string;
  /** Troubleshooter or GM-controlled character; absent for a named NPC. */
  readonly characterId?: CharacterId;
  readonly name: string;
  /** NPCs only; characters use their current clearance. */
  readonly clearance?: Clearance;
  readonly bump: number;
}

export interface CombatState {
  readonly round: number;
  /** In table order (clockwise). */
  readonly combatants: readonly Combatant[];
  readonly startIndex: number;
  /** The Computer acts before everyone this round. */
  readonly computerFirst: boolean;
  /** A Computer symbol came up this round: it acts first next round. */
  readonly computerFirstNext: boolean;
  readonly nextCombatantId: number;
}

export interface InitiativeGroup {
  /** Effective clearance step, 0 = Infrared. May exceed Ultraviolet after bumps. */
  readonly step: number;
  readonly label: string;
  readonly combatantIds: readonly string[];
}

/** Just what initiative reads from a character; works on public projections too. */
export type InitiativeCharacters = Readonly<Record<string, Pick<Character, "clearance" | "throttled">>>;

export function effectiveStep(c: Combatant, characters: InitiativeCharacters): number {
  const ch = c.characterId !== undefined ? characters[c.characterId] : undefined;
  const base = clearanceIndex(ch?.clearance ?? c.clearance ?? "red");
  return Math.max(0, base + c.bump - (ch?.throttled ?? 0));
}

/** Initiative groups for the current round, highest first. */
export function initiativeOrder(combat: CombatState, characters: InitiativeCharacters): InitiativeGroup[] {
  const n = combat.combatants.length;
  const seated = combat.combatants.map((_, i) => combat.combatants[(combat.startIndex + i) % n]).filter((c) => c !== undefined);
  const groups = new Map<number, string[]>();
  for (const c of seated) {
    const step = effectiveStep(c, characters);
    groups.set(step, [...(groups.get(step) ?? []), c.id]);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => b - a)
    .map(([step, combatantIds]) => ({ step, label: CLEARANCES[step] ?? `${CLEARANCES.at(-1) ?? ""} +${String(step - CLEARANCES.length + 1)}`, combatantIds }));
}

type CombatAction = Extract<
  Action,
  { type: "startCombat" | "addCombatant" | "removeCombatant" | "setBump" | "nextRound" | "setComputerFirst" | "endCombat" }
>;

export type CombatChange = CombatAction["type"];

export function applyCombatAction(state: GameState, action: CombatAction): GameState | string {
  const gm = action.by.kind === "gm";
  if (action.type === "startCombat") {
    if (!gm) return "only the GM can start combat";
    if (state.combat) return "a combat is already running";
    if (action.combatants.length === 0) return "combat needs combatants";
    let combat: CombatState = { round: 1, combatants: [], startIndex: 0, computerFirst: false, computerFirstNext: false, nextCombatantId: 1 };
    for (const spec of action.combatants) {
      const added = addCombatant(state, combat, spec);
      if (typeof added === "string") return added;
      combat = added;
    }
    const startIndex = action.startIndex ?? 0;
    if (!Number.isInteger(startIndex) || startIndex < 0 || startIndex >= combat.combatants.length) return "invalid starting seat";
    return { ...state, combat: { ...combat, startIndex } };
  }
  const combat = state.combat;
  if (!combat) return "no combat is running";
  switch (action.type) {
    case "addCombatant": {
      if (!gm) return "only the GM can add combatants";
      const added = addCombatant(state, combat, action.combatant);
      return typeof added === "string" ? added : { ...state, combat: added };
    }
    case "removeCombatant": {
      if (!gm) return "only the GM can remove combatants";
      const index = combat.combatants.findIndex((c) => c.id === action.combatantId);
      if (index < 0) return `no combatant ${action.combatantId}`;
      const combatants = combat.combatants.filter((c) => c.id !== action.combatantId);
      if (combatants.length === 0) return "that would leave nobody; end the combat instead";
      const startIndex = combat.startIndex > index ? combat.startIndex - 1 : combat.startIndex % combatants.length;
      return { ...state, combat: { ...combat, combatants, startIndex } };
    }
    case "setBump": {
      const c = combat.combatants.find((x) => x.id === action.combatantId);
      if (!c) return `no combatant ${action.combatantId}`;
      const owner = c.characterId !== undefined ? state.characters[c.characterId]?.owner : undefined;
      if (!gm && !(action.by.kind === "player" && owner === action.by.playerId)) return "you can only bump your own Troubleshooter";
      if (!Number.isInteger(action.bump) || action.bump < 0 || action.bump > MAX_BUMP) return `bump must be 0–${String(MAX_BUMP)}`;
      if (state.rolls.some((r) => r.characterId === c.characterId && r.phase !== "requested" && r.phase !== "countered")) {
        return "bumps are set before the roll";
      }
      return { ...state, combat: { ...combat, combatants: combat.combatants.map((x) => (x.id === c.id ? { ...x, bump: action.bump } : x)) } };
    }
    case "nextRound":
      if (!gm) return "only the GM can start the next round";
      return {
        ...state,
        combat: {
          ...combat,
          round: combat.round + 1,
          startIndex: (combat.startIndex + 1) % combat.combatants.length,
          combatants: combat.combatants.map((c) => ({ ...c, bump: 0 })),
          computerFirst: combat.computerFirstNext,
          computerFirstNext: false,
        },
      };
    case "setComputerFirst":
      if (!gm) return "only the GM decides when the Computer acts";
      return { ...state, combat: { ...combat, computerFirst: action.value } };
    case "endCombat": {
      if (!gm) return "only the GM can end combat";
      const { combat: _ended, ...rest } = state;
      void _ended;
      return rest;
    }
  }
}

function addCombatant(
  state: GameState,
  combat: CombatState,
  spec: { readonly characterId?: CharacterId; readonly name?: string; readonly clearance?: Clearance },
): CombatState | string {
  const id = `k${String(combat.nextCombatantId)}`;
  let combatant: Combatant;
  if (spec.characterId !== undefined) {
    const ch: Character | undefined = state.characters[spec.characterId];
    if (!ch) return `no character ${spec.characterId}`;
    if (combat.combatants.some((c) => c.characterId === ch.id)) return `${ch.name} is already in the fight`;
    combatant = { id, characterId: ch.id, name: ch.name, bump: 0 };
  } else {
    const name = spec.name?.trim() ?? "";
    if (name === "" || name.length > 80) return "an NPC combatant needs a name (1–80 characters)";
    if (!(CLEARANCES as readonly unknown[]).includes(spec.clearance)) return `invalid clearance for ${name}`;
    combatant = { id, name, ...(spec.clearance !== undefined && { clearance: spec.clearance }), bump: 0 };
  }
  return { ...combat, combatants: [...combat.combatants, combatant], nextCombatantId: combat.nextCombatantId + 1 };
}

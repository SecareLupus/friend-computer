import { WOUNDS, type GearItem, type Wound } from "./character.js";

/** Wound boxes, as stored on a character. */
export type WoundBoxes = Readonly<Record<Wound, boolean>>;

/**
 * Specific wound (p34): check that box; if it is already checked, the next unchecked,
 * more severe one. Beyond Dead nothing more happens.
 */
export function applySpecificWound(boxes: WoundBoxes, wound: Wound): WoundBoxes {
  for (let i = WOUNDS.indexOf(wound); i < WOUNDS.length; i++) {
    const w = WOUNDS[i];
    if (w !== undefined && !boxes[w]) return { ...boxes, [w]: true };
  }
  return boxes;
}

/** Generic wound (p34): the first unchecked box from Hurt down. */
export function applyGenericWound(boxes: WoundBoxes): WoundBoxes {
  return applySpecificWound(boxes, "hurt");
}

/**
 * Damage from a hit (pp. 34, 137): net successes equal to the DIFF cause a Hurt wound;
 * each success past it makes the wound one step worse. `margin` = net − DIFF (≥ 0 on a hit).
 */
export function woundForMargin(margin: number): Wound {
  return WOUNDS[Math.min(Math.max(margin, 0), WOUNDS.length - 1)] ?? "dead";
}

/**
 * Healing (pp. 34, 40): erase the most severe wounds, one per `count`. Never undoes Dead;
 * that takes a new clone (or GM fiat).
 */
export function healWounds(boxes: WoundBoxes, count: number): WoundBoxes {
  const next: Record<Wound, boolean> = { ...boxes };
  let left = count;
  for (const w of ["maimed", "injured", "hurt"] as const) {
    if (left > 0 && next[w]) {
      next[w] = false;
      left--;
    }
  }
  return next;
}

/**
 * Armour against an attack (p33, D20): the best Level among the defender's armour that stops
 * at least one of the attacker's declared weapons. Armour without `protects` stops anything;
 * an attack with no typed weapon is stopped by any armour. Armour does not stack.
 */
export function armourAgainst(defenderGear: readonly GearItem[], weapons: readonly GearItem[]): number {
  const types = weapons.flatMap((w) => (w.damageType !== undefined ? [w.damageType] : []));
  const levels = defenderGear
    .filter((g) => g.kind === "armour")
    .filter((a) => a.protects === undefined || types.length === 0 || types.some((t) => a.protects?.includes(t)))
    .map((a) => a.level);
  return Math.max(0, ...levels);
}

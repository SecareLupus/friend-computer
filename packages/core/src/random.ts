import { SKILLS, type CharacterData, type Skill } from "./character.js";
import { DRAFT_ROUNDS, draftSkill, finishedCharacter, newSeat, validTables, type CreationState, type CreationTables } from "./creation.js";
import type { RngCursor } from "./rng.js";
import type { PlayerId } from "./types.js";

/**
 * Random Troubleshooters (D22): the guided-creation rules with every choice drawn at
 * random. A team runs a simulated Skill draft between its seats (p20); "spread" gives each
 * character the non-competitive ratings (p21).
 */

export interface RandomTables extends CreationTables {
  readonly names: readonly string[];
  readonly violenceButtons: readonly string[];
  readonly treasonButtons: readonly string[];
}

export function validRandomTables(t: unknown): t is RandomTables {
  if (!validTables(t)) return false;
  const x = t as Partial<RandomTables>;
  const list = (v: unknown) =>
    Array.isArray(v) && v.length > 0 && v.length <= 1000 && v.every((s) => typeof s === "string" && s.trim() !== "" && s.length <= 500);
  return list(x.names) && list(x.violenceButtons) && list(x.treasonButtons) && (x.names ?? []).every((n) => /^[A-Za-z][A-Za-z' ]{0,39}$/.test(n));
}

const pick = <T>(rng: RngCursor, list: readonly T[]): T => {
  const v = list[rng.int(0, list.length - 1)];
  if (v === undefined) throw new RangeError("empty table");
  return v;
};

/** Fisher–Yates on a copy. */
export function shuffled<T>(rng: RngCursor, list: readonly T[]): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = rng.int(0, i);
    [out[i], out[j]] = [out[j] as T, out[i] as T];
  }
  return out;
}

export const randomSectorCode = (rng: RngCursor): string => Array.from({ length: 3 }, () => String.fromCharCode(65 + rng.int(0, 25))).join("");

/**
 * `owners` has one entry per character: a player, or undefined for GM-controlled.
 * Names are distinct within the team while the table lasts.
 */
export function randomTeam(rng: RngCursor, tables: RandomTables, owners: readonly (PlayerId | undefined)[], style: "draft" | "spread"): CharacterData[] {
  const seatIds = owners.map((o, i) => o ?? `#unowned${String(i)}`);
  const names = shuffled(rng, tables.names);
  let creation: CreationState = {
    mode: style === "draft" && owners.length > 1 ? "draft" : "free",
    tables,
    round: 1,
    startSeat: 0,
    turn: 0,
    seats: seatIds.map((id, i) => ({
      ...newSeat(id, randomSectorCode(rng)),
      name: names[i % names.length] ?? "Ann",
      serviceGroupId: pick(rng, tables.serviceGroups).id,
      societyId: pick(rng, tables.societies).id,
      powerId: pick(rng, tables.powers).id,
      violenceButton: pick(rng, tables.violenceButtons),
      treasonButton: pick(rng, tables.treasonButtons),
    })),
  };
  if (creation.mode === "draft") {
    for (let i = 0; i < DRAFT_ROUNDS * owners.length; i++) {
      const seat = creation.seats[(creation.startSeat + creation.turn) % creation.seats.length];
      const open = SKILLS.filter((s) => seat?.skills[s] === undefined);
      const r = draftSkill(creation, pick(rng, open));
      if (typeof r === "string") throw new Error(r);
      creation = r.creation;
    }
  } else {
    creation = {
      ...creation,
      seats: creation.seats.map((seat) => {
        const skills = shuffled(rng, SKILLS.filter((s) => s !== "guns")).slice(0, 10);
        const ratings = Object.fromEntries(skills.map((s, i) => [s, i < 5 ? i + 1 : -(i - 4)])) as Partial<Record<Skill, number>>;
        return { ...seat, skills: { guns: 2, ...ratings } };
      }),
    };
  }
  return creation.seats.map((seat, i) => {
    const data = finishedCharacter(creation, seat);
    if (typeof data === "string") throw new Error(data);
    if (owners[i] !== undefined) return data;
    const { owner: _o, ...unowned } = data;
    void _o;
    return unowned;
  });
}

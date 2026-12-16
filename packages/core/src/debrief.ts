import { FLAGS, fullName, MAX_MOXIE, RATING_MAX, SKILLS, STATS, type Character, type CharacterId, type Skill, type Stat } from "./character.js";
import type { CharacterLog } from "./consequences.js";
import type { GameState } from "./state.js";
import type { Action, ContentEventBody, PlayerId } from "./types.js";

/**
 * Debriefing (pp. 13, 26). The GM rules whether the mission objective was met and scores
 * each secret objective a Troubleshooter received; players vote for Troubleshooter of the
 * Weekcycle (anyone but themselves); the GM picks the winners (D20: breaks ties, may award
 * all tied) and finishes. Effects are applied at once and a run summary is kept.
 *
 * - Mission objective not met: everyone −100 XP and +1 flag (p13). Met: +1 UP each (p26).
 * - Reached debriefing, not dead-dead: +1 UP (p26).
 * - Secret objective met: +200 XP, +2 Moxie. Failed: −100 XP and −2 Moxie, and/or shot
 *   (−1 clone), as the GM chooses (p13).
 * - Weekcycle: +200 XP, +2 Moxie, −1 flag, +1 clone, +1 UP (pp. 13, 26).
 * - Upgrade Points: earned always (in a one-shot they are the score, p26); spent only
 *   during debriefing and only when the GM turns upgrades on (the meta-layer, D22):
 *   Stat +1 = 3 UP, Skill +1 = 1 UP (max 5), clone = 1 UP.
 */

export type ObjectiveScore = "met" | "failed" | "unscored";
export type FailPenalty = "xpMoxie" | "clone" | "both";

export interface ObjectiveVerdict {
  readonly score: ObjectiveScore;
  readonly penalty?: FailPenalty;
}

export interface DebriefState {
  readonly missionMet?: boolean;
  /** Keyed `<characterId>:<index into secret.objectives>`. Unlisted = unscored. */
  readonly scores: Readonly<Record<string, ObjectiveVerdict>>;
  /** One vote per player. */
  readonly votes: Readonly<Record<PlayerId, CharacterId>>;
  readonly finished: boolean;
}

export interface RunSummaryEntry {
  readonly characterId: CharacterId;
  readonly name: string;
  readonly deadDead: boolean;
  readonly xp: number;
  readonly up: number;
  readonly weekcycle: boolean;
  readonly objectivesMet: number;
  readonly objectivesFailed: number;
}

export interface RunSummary {
  readonly run: number;
  readonly title: string;
  readonly missionMet: boolean;
  readonly entries: readonly RunSummaryEntry[];
}

export const EMPTY_DEBRIEF: DebriefState = { scores: {}, votes: {}, finished: false };
export const UP_COST = { stat: 3, skill: 1, clone: 1 } as const;
const MAX_HISTORY = 100;

export const isDeadDead = (c: Character): boolean => c.wounds.dead && c.clonesRemaining < 1;
const clampMoxie = (m: number) => Math.max(0, Math.min(MAX_MOXIE, m));
const clampFlags = (f: number) => Math.max(0, Math.min(FLAGS.length - 1, f));

/** Vote counts per character, highest first. */
export function tally(debrief: DebriefState): [CharacterId, number][] {
  const counts = new Map<CharacterId, number>();
  for (const id of Object.values(debrief.votes)) counts.set(id, (counts.get(id) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1]);
}

/** The top-voted characters (all tied ones). */
export function leaders(debrief: DebriefState): CharacterId[] {
  const t = tally(debrief);
  const top = t[0]?.[1] ?? 0;
  return top === 0 ? [] : t.filter(([, n]) => n === top).map(([id]) => id);
}

type DebriefAction = Extract<Action, { type: "scoreDebrief" | "castVote" | "finishDebrief" | "spendUpgrade" | "reopenDebrief" }>;

export interface DebriefStep {
  readonly state: GameState;
  readonly content: readonly ContentEventBody[];
  readonly log: readonly CharacterLog[];
}

/** Being shot (−1 clone): like death and decanting (p35, D20), or dead-dead if none remain. */
function shoot(c: Character): Character {
  if (c.clonesRemaining < 1) return { ...c, wounds: { hurt: false, injured: false, maimed: false, dead: true } };
  const { losingIt: _l, ...rest } = c;
  void _l;
  return { ...rest, cloneNumber: c.cloneNumber + 1, clonesRemaining: c.clonesRemaining - 1, moxie: 4, wounds: { hurt: false, injured: false, maimed: false, dead: false }, treasonStars: 0 };
}

export function applyDebriefAction(state: GameState, action: DebriefAction): DebriefStep | string {
  const debrief = state.debrief ?? EMPTY_DEBRIEF;
  const gm = { kind: "gm" } as const;
  const inDebriefing = state.run.phase === "debriefing";
  switch (action.type) {
    case "scoreDebrief": {
      if (action.by.kind !== "gm") return "only the GM scores the debriefing";
      if (debrief.finished) return "the debriefing is finished";
      let scores = { ...debrief.scores };
      for (const [key, v] of Object.entries(action.scores ?? {})) {
        const [id, index] = key.split(":");
        const c = state.characters[id ?? ""];
        if (!c || !Number.isInteger(Number(index)) || (c.secret.objectives ?? [])[Number(index)] === undefined) return `no objective ${key}`;
        if (!["met", "failed", "unscored"].includes(v.score)) return "score must be met, failed or unscored";
        if (v.penalty !== undefined && !["xpMoxie", "clone", "both"].includes(v.penalty)) return "unknown penalty";
        scores = { ...scores, [key]: v };
      }
      const next: DebriefState = { ...debrief, scores, ...(action.missionMet !== undefined && { missionMet: action.missionMet }) };
      return { state: { ...state, debrief: next }, content: [{ type: "debriefUpdated", by: action.by, audience: gm, change: "scored" }], log: [] };
    }
    case "castVote": {
      if (action.by.kind !== "player") return "players vote";
      if (!inDebriefing) return "votes are cast at debriefing";
      if (debrief.finished) return "the vote is over";
      const voter = action.by.playerId;
      if (!Object.values(state.characters).some((c) => c.owner === voter)) return "only Troubleshooters' players vote";
      const target = state.characters[action.characterId];
      if (!target) return `no character ${action.characterId}`;
      if (target.owner === voter) return "vote for someone other than yourself (p13)";
      return {
        state: { ...state, debrief: { ...debrief, votes: { ...debrief.votes, [voter]: target.id } } },
        content: [{ type: "debriefUpdated", by: action.by, audience: { kind: "players", playerIds: [voter] }, change: "voted" }],
        log: [],
      };
    }
    case "reopenDebrief": {
      if (action.by.kind !== "gm") return "only the GM";
      if (debrief.finished) return "already finished; effects are applied";
      return { state: { ...state, debrief: EMPTY_DEBRIEF }, content: [{ type: "debriefUpdated", by: action.by, audience: gm, change: "reset" }], log: [] };
    }
    case "finishDebrief": {
      if (action.by.kind !== "gm") return "only the GM finishes the debriefing";
      if (!inDebriefing) return "move the mission to Debriefing first";
      if (debrief.finished) return "already finished";
      if (debrief.missionMet === undefined) return "rule whether the mission objective was met";
      if (!Array.isArray(action.winners) || !action.winners.every((id) => state.characters[id] !== undefined)) return "unknown winner";
      const winners = new Set(action.winners);
      const met = debrief.missionMet;
      const log: CharacterLog[] = [];
      const entries: RunSummaryEntry[] = [];
      const characters: Record<CharacterId, Character> = { ...state.characters };
      for (const before of Object.values(state.characters)) {
        const deadDead = isDeadDead(before);
        let c = before;
        const reasons: string[] = [];
        let up = 0;
        if (!met) {
          c = { ...c, xp: c.xp - 100, treasonStars: clampFlags(c.treasonStars + 1) };
          reasons.push("mission failed: −100 XP, +1 flag");
        } else if (!deadDead) {
          up += 1;
        }
        if (!deadDead) up += 1;
        let objectivesMet = 0;
        let objectivesFailed = 0;
        let shot = false;
        (c.secret.objectives ?? []).forEach((text, i) => {
          const v = debrief.scores[`${c.id}:${String(i)}`];
          if (!v || v.score === "unscored") return;
          if (v.score === "met") {
            objectivesMet++;
            c = { ...c, xp: c.xp + 200, moxie: clampMoxie(c.moxie + 2) };
            reasons.push(`secret objective met (${text.slice(0, 40)}): +200 XP, +2 Moxie`);
            return;
          }
          objectivesFailed++;
          const penalty = v.penalty ?? "xpMoxie";
          if (penalty !== "clone") {
            c = { ...c, xp: c.xp - 100, moxie: clampMoxie(c.moxie - 2) };
            reasons.push(`secret objective failed: −100 XP, −2 Moxie`);
          }
          if (penalty !== "xpMoxie") {
            shot = true;
            reasons.push("secret objective failed: taken out back and shot (−1 clone)");
          }
        });
        if (winners.has(c.id)) {
          c = { ...c, xp: c.xp + 200, moxie: clampMoxie(c.moxie + 2), treasonStars: clampFlags(c.treasonStars - 1), clonesRemaining: c.clonesRemaining + 1 };
          if (!deadDead) up += 1;
          reasons.push("Troubleshooter of the Weekcycle: +200 XP, +2 Moxie, −1 flag, +1 clone, +1 UP");
        }
        if (shot) c = shoot(c);
        if (up > 0) {
          c = { ...c, upgradePoints: (c.upgradePoints ?? 0) + up };
          reasons.push(`+${String(up)} Upgrade Point${up === 1 ? "" : "s"}`);
        }
        characters[c.id] = c;
        if (reasons.length > 0) log.push({ characterId: c.id, name: c.name, reason: `debriefing: ${reasons.join("; ")}` });
        entries.push({ characterId: c.id, name: fullName(c), deadDead, xp: c.xp - before.xp, up, weekcycle: winners.has(c.id), objectivesMet, objectivesFailed });
      }
      const title = state.mission?.slots.find((s) => s.kind === "section" && /name|title/i.test(s.title))?.value ?? `Mission ${String(state.run.number)}`;
      const summary: RunSummary = { run: state.run.number, title, missionMet: met, entries };
      return {
        state: { ...state, characters, debrief: { ...debrief, finished: true }, history: [...state.history, summary].slice(-MAX_HISTORY) },
        content: [{ type: "debriefFinished", by: action.by, audience: { kind: "all" }, summary, upgrades: state.run.upgrades }],
        log,
      };
    }
    case "spendUpgrade": {
      const c = state.characters[action.characterId];
      if (!c) return `no character ${action.characterId}`;
      if (action.by.kind === "player" && c.owner !== action.by.playerId) return "spend your own Upgrade Points";
      if (!state.run.upgrades) return "upgrades are off for this game";
      if (!inDebriefing || !debrief.finished) return "Upgrade Points are spent only during debriefing (p26)";
      const b = action.buy;
      const cost = UP_COST[b.kind];
      if ((c.upgradePoints ?? 0) < cost) return `needs ${String(cost)} UP`;
      let next: Character;
      let what: string;
      if (b.kind === "stat") {
        if (!STATS.includes(b.stat)) return "unknown Stat";
        if (c.stats[b.stat] >= RATING_MAX) return "Stats max out at 5";
        next = { ...c, stats: { ...c.stats, [b.stat]: c.stats[b.stat] + 1 } as Record<Stat, number> };
        what = `${b.stat} +1`;
      } else if (b.kind === "skill") {
        if (!SKILLS.includes(b.skill)) return "unknown Skill";
        if (c.skills[b.skill] >= RATING_MAX) return "Skills max out at 5";
        next = { ...c, skills: { ...c.skills, [b.skill]: c.skills[b.skill] + 1 } as Record<Skill, number> };
        what = `${b.skill} +1`;
      } else {
        next = { ...c, clonesRemaining: c.clonesRemaining + 1, bonusClones: (c.bonusClones ?? 0) + 1 };
        what = "an extra clone";
      }
      next = { ...next, upgradePoints: (c.upgradePoints ?? 0) - cost };
      return {
        state: { ...state, characters: { ...state.characters, [c.id]: next } },
        content: [{ type: "debriefUpdated", by: action.by, audience: { kind: "all" }, change: "upgraded" }],
        log: [{ characterId: c.id, name: c.name, reason: `spent ${String(cost)} UP: ${what}` }],
      };
    }
  }
}

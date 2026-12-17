import {
  RUN_PHASE_LABELS,
  SKILL_LABELS,
  STAT_LABELS,
  type Audience,
  type BridgeUser,
  type CombatChange,
  type GameEvent,
  type Issuer,
  type NodeRollResult,
  type PlayerId,
  type RollChange,
  type RollTerms,
  type RollView,
} from "@friend-computer/core";

/** Display names reported by the connected VTT. Unknown ids are shown as-is. */
const names = new Map<PlayerId, string>();

export function setUserNames(users: readonly BridgeUser[]): void {
  names.clear();
  for (const u of users) names.set(u.id, u.name);
}

export function nameOf(id: PlayerId): string {
  return names.get(id) ?? id;
}

const nameList = (ids: readonly PlayerId[]) => ids.map(nameOf).join(", ");

export function describeIssuer(by: Issuer): string {
  return by.kind === "gm" ? "GM" : nameOf(by.playerId);
}

export function describeAudience(a: Audience): string {
  const base = a.kind === "gm" ? "GM only" : a.kind === "all" ? "everyone" : `players: ${nameList(a.playerIds)}`;
  return "excludeGm" in a && a.excludeGm === true ? `${base} (hidden from GM)` : base;
}

export function describeRoll(r: NodeRollResult): string {
  const dice = r.dice.length > 0 ? r.dice.join(" ") : "—";
  return `NODE ${String(r.node)}: [${dice}] + Computer die ${String(r.computerDie)} → ${String(r.successes)} success${r.successes === 1 ? "" : "es"}`;
}

export function describeTerms(t: RollTerms): string {
  return `${STAT_LABELS[t.stat]} + ${SKILL_LABELS[t.skill]}${t.secret ? " (secret)" : ""}`;
}

const COMBAT_CHANGES: Record<CombatChange, string> = {
  startCombat: "started",
  addCombatant: "combatant added",
  removeCombatant: "combatant removed",
  setBump: "bump",
  nextRound: "next round",
  setComputerFirst: "Computer-first changed",
  endCombat: "ended",
};

const CHANGES: Record<RollChange, string> = {
  requestRoll: "requested",
  acceptRoll: "accepted",
  counterRoll: "counter-proposed",
  answerCounter: "counter answered",
  adjustRoll: "adjusted",
  declareGear: "rolled",
  tellOutcome: "outcome told",
  spendMoxie: "Moxie spent",
  passMoxie: "Moxie passed",
  closeMoxie: "resolved",
  cancelRoll: "cancelled",
};

function describeRollView(change: RollChange, r: RollView, characterName: (id: string) => string): string {
  const who = characterName(r.characterId);
  const head = `Roll #${String(r.id)} ${CHANGES[change]}: ${who} — ${r.action} (${describeTerms(r.terms)})`;
  if (change === "counterRoll" && r.counter) return `${head} → proposes ${describeTerms(r.counter)}: “${r.counter.reason}”`;
  if (change === "spendMoxie") {
    const s = r.spends.at(-1);
    return s ? `${head} → ${characterName(s.characterId)} spends ${String(s.spent)} Moxie to ${s.direction}` : head;
  }
  if (change === "closeMoxie" && r.outcome?.net !== undefined) return `${head} → ${String(r.outcome.net)} net successes`;
  return head;
}

/** One-line summary of any event, for the GM log. */
export function describeEvent(e: GameEvent, characterName: (id: string) => string = (id) => id): string {
  switch (e.type) {
    case "nodeRolled":
      return `${e.label ? `${e.label} — ` : ""}${describeRoll(e.result)}`;
    case "noteSent":
      return `${e.by.kind === "player" ? "[OOC] " : ""}Note to ${nameList(e.to)}: ${e.text}`;
    case "rollUpdated":
      return describeRollView(e.change, e.roll, characterName);
    case "draftCreated":
      return `Draft #${String(e.draft.id)} created`;
    case "draftDiscarded":
      return `Draft #${String(e.draftId)} discarded`;
    case "autoPublishChanged":
      return `Auto-publish ${e.eventType}: ${e.enabled ? "on" : "off"}`;
    case "characterChanged":
      return e.change === "updated" && e.reason ? `${e.name}: ${e.reason}` : `Character ${e.name} ${e.change}${e.reason ? ` (${e.reason})` : ""}`;
    case "missionUpdated":
      return `Mission: ${e.change}`;
    case "detailRolled":
      return `${e.entry.label}: ${e.entry.text}`;
    case "oracleAnswered":
      return `Oracle: ${e.entry.question || "(no question)"} — ${e.entry.answer}`;
    case "assistUpdated":
      return `Assist: ${e.change}`;
    case "eventsUpdated":
      return `Events: ${e.change}`;
    case "eventRan":
      return `Event: ${e.title}`;
    case "npcUpdated":
      return `NPC ${e.npcId}: ${e.change}`;
    case "debriefUpdated":
      return `Debriefing: ${e.change}`;
    case "debriefFinished":
      return `Debriefing finished: ${e.summary.title} (${e.summary.missionMet ? "objective met" : "objective failed"})`;
    case "missionIssued":
      return `Mission issued: ${e.briefing.title}`;
    case "objectiveIssued":
      return "Secret objective handed out";
    case "hookSent":
      return "Bait note sent";
    case "objectiveDelivered":
      return `New public objective: ${e.text}`;
    case "mapUpdated":
      switch (e.change) {
        case "generated":
          return `Sector ${e.sectorCode} generated`;
        case "cleared":
          return `Sector ${e.sectorCode} discarded`;
        case "moved":
          return `The team moves to ${e.subsectorName ?? e.subsectorId}`;
        case "rerolled":
          return `${e.subsectorId} re-rolled`;
        case "locked":
          return `${e.subsectorId}: room lock changed`;
        case "revealed":
          return `${e.subsectorId}: secrets shown to players changed`;
      }
      return "Map";
    case "runUpdated":
      switch (e.change) {
        case "phase":
          return `Mission ${String(e.run.number)}: ${RUN_PHASE_LABELS[e.run.phase]}`;
        case "started":
          return `Mission ${String(e.run.number)} begins (${String(e.run.clonesPerMission)} clones each)`;
        case "options":
          return `Clones per mission: ${String(e.run.clonesPerMission)}`;
        case "duties":
          return "Mandatory Bonus Duties assigned";
      }
      return "Mission";
    case "creationUpdated":
      switch (e.change) {
        case "started":
          return `Character creation started (${e.mode === "free" ? "non-competitive" : "Skill draft"})`;
        case "details":
          return `${e.playerId !== undefined ? nameOf(e.playerId) : "A player"} updated their Troubleshooter`;
        case "drafted": {
          const p = e.pick;
          if (!p) return "Draft pick";
          return `${nameOf(p.picker)} takes ${SKILL_LABELS[p.skill]} +${String(p.round)}; ${nameOf(p.receiver)} gets ${SKILL_LABELS[p.receiverSkill]} −${String(p.round)}`;
        }
        case "finished":
          return "Character creation finished";
        case "cancelled":
          return "Character creation cancelled";
      }
      return "Character creation";
    case "combatUpdated":
      return e.combat ? `Combat: ${COMBAT_CHANGES[e.change]} (round ${String(e.combat.round)})` : "Combat ended";
    case "accusationUpdated": {
      const a = e.accusation;
      const head = `${characterName(a.accuserId)} accuses ${characterName(a.accusedId)}: ${a.charge}`;
      return e.change === "made" ? `${a.private ? "[private report] " : ""}${head}` : `Accusation #${String(a.id)} ${e.change} (${head})`;
    }
    case "powerUpdated":
      return e.change === "used"
        ? `${characterName(e.use.characterId)} secretly uses ${e.use.power} on ${e.use.target} (${String(e.use.moxie)} Moxie); cover: ${e.use.cover}`
        : `Power use #${String(e.use.id)} closed${e.note ? `: ${e.note}` : ""}`;
    case "favourUpdated": {
      const f = e.favour;
      const who = characterName(f.characterId);
      switch (e.change) {
        case "requested":
          return `${who} asks their ${f.source === "serviceGroup" ? "service group" : "secret society"} for a favour: ${f.request}`;
        case "priced":
          return `Favour #${String(f.id)} priced at ${String(f.cost)} Moxie`;
        case "accepted":
          return `${who} pays ${String(f.cost)} Moxie for favour #${String(f.id)}`;
        case "declined":
          return `${who} declines favour #${String(f.id)}`;
        case "refused":
          return `Favour #${String(f.id)} refused${e.reason ? `: ${e.reason}` : ""}`;
      }
    }
  }
}

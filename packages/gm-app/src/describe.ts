import type { Audience, GameEvent, Issuer, NodeRollResult } from "@friend-computer/core";

export function describeIssuer(by: Issuer): string {
  return by.kind === "gm" ? "GM" : by.playerId;
}

export function describeAudience(a: Audience): string {
  const base = a.kind === "gm" ? "GM only" : a.kind === "all" ? "everyone" : `players: ${a.playerIds.join(", ")}`;
  return "excludeGm" in a && a.excludeGm === true ? `${base} (hidden from GM)` : base;
}

export function describeRoll(r: NodeRollResult): string {
  const dice = r.dice.length > 0 ? r.dice.join(" ") : "—";
  return `NODE ${String(r.node)}: [${dice}] + Computer die ${String(r.computerDie)} → ${String(r.successes)} success${r.successes === 1 ? "" : "es"}`;
}

/** One-line summary of any event, for the GM log. */
export function describeEvent(e: GameEvent): string {
  switch (e.type) {
    case "nodeRolled":
      return `${e.label ? `${e.label} — ` : ""}${describeRoll(e.result)}`;
    case "noteSent":
      return `${e.by.kind === "player" ? "[OOC] " : ""}Note to ${e.to.join(", ")}: ${e.text}`;
    case "draftCreated":
      return `Draft #${String(e.draft.id)} created`;
    case "draftDiscarded":
      return `Draft #${String(e.draftId)} discarded`;
    case "autoPublishChanged":
      return `Auto-publish ${e.eventType}: ${e.enabled ? "on" : "off"}`;
  }
}

import type { Audience, GameEvent, NodeRollResult } from "@friend-computer/core";

/**
 * Pure helpers that turn engine events into Foundry chat message data.
 * No Foundry globals here, so they are unit-testable.
 */

export interface UserInfo {
  readonly id: string;
  readonly name: string;
  readonly isGM: boolean;
}

/**
 * Foundry whisper list for an audience. `[]` means public. The GM's client authors
 * every message, so the GM always sees it (D5).
 *
 * Never broadcasts a restricted event (adapter contract rule 6): if none of the
 * audience's players exist in this world, the message goes to the GMs only.
 * `excludeGm` is a placeholder (D5) and is ignored here for now.
 */
export function whisperFor(audience: Audience, users: readonly UserInfo[]): string[] {
  const gms = users.filter((u) => u.isGM).map((u) => u.id);
  switch (audience.kind) {
    case "all":
      return [];
    case "gm":
      return gms;
    case "players": {
      const known = new Set(users.map((u) => u.id));
      const ids = audience.playerIds.filter((id) => known.has(id));
      return ids.length > 0 ? ids : gms;
    }
  }
}

export function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function rollCardHtml(result: NodeRollResult, label?: string): string {
  const dice = result.dice.length > 0 ? result.dice.join(" ") : "—";
  const plural = result.successes === 1 ? "" : "es";
  return [
    `<div class="fc-card">`,
    label ? `<strong>${escapeHtml(label)}</strong>` : "",
    `<span class="fc-dice">NODE ${String(result.node)}: [${dice}] + Computer die ${String(result.computerDie)}</span>`,
    `<span>${String(result.successes)} success${plural}</span>`,
    result.computerAttention ? `<span class="fc-attention">The Computer is paying attention.</span>` : "",
    `</div>`,
  ].join("");
}

export function noteHtml(fromName: string, toNames: readonly string[], text: string): string {
  return [
    `<div class="fc-card">`,
    `<em>Private note from ${escapeHtml(fromName)} to ${escapeHtml(toNames.join(", "))}</em>`,
    `<p>${escapeHtml(text)}</p>`,
    `</div>`,
  ].join("");
}

/** Chat message data for a deliverable event, or undefined for events chat doesn't show. */
export function chatDataFor(
  event: GameEvent,
  users: readonly UserInfo[],
  systemId: string,
): Record<string, unknown> | undefined {
  const nameOf = (id: string) => users.find((u) => u.id === id)?.name ?? "Unknown citizen";
  switch (event.type) {
    case "nodeRolled":
      return {
        content: rollCardHtml(event.result, event.label),
        whisper: whisperFor(event.audience, users),
        speaker: { alias: event.by.kind === "gm" ? "Friend Computer" : nameOf(event.by.playerId) },
        flags: { [systemId]: { eventId: event.id } },
      };
    case "noteSent": {
      const from = event.by.kind === "gm" ? "Friend Computer" : nameOf(event.by.playerId);
      return {
        content: noteHtml(from, event.to.map(nameOf), event.text),
        whisper: whisperFor(event.audience, users),
        speaker: { alias: from },
        flags: { [systemId]: { eventId: event.id, ooc: event.by.kind === "player" } },
      };
    }
    case "draftCreated":
    case "draftDiscarded":
    case "autoPublishChanged":
      return undefined; // GM-app only (adapter contract rule 9)
  }
}

import { RUN_PHASE_LABELS, SKILL_LABELS, type Audience, type GameEvent, type NodeRollResult, type RollChange, type RollView } from "@friend-computer/core";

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

/**
 * Chat card for a roll step. Only the steps players should see in chat get one: the
 * dice, the GM's word on a secret roll, the final result, a cancellation. The rest of
 * the exchange happens in the roll panel. `roll` is already redacted by the engine.
 */
export function rollStepHtml(change: RollChange, roll: RollView, who: string): string | undefined {
  const head = `<strong>${escapeHtml(who)}</strong>: ${escapeHtml(roll.action)}`;
  const diff = roll.difficulty !== undefined ? ` vs DIFF ${String(roll.difficulty)}` : "";
  switch (change) {
    case "declareGear": {
      if (!roll.dice) return `<div class="fc-card">${head}<span>The GM rolls in secret.</span></div>`;
      const faces = roll.dice.faces.join(" ");
      const attention = roll.dice.computerAttention ? `<span class="fc-attention">The Computer is paying attention.</span>` : "";
      return `<div class="fc-card">${head}<span class="fc-dice">NODE ${String(roll.dice.node)}: [${faces}]${diff}</span>${attention}<span>Moxie may now be spent.</span></div>`;
    }
    case "tellOutcome":
      return `<div class="fc-card">${head}<span>${roll.perceived === "success" ? "As far as you can tell, it worked." : "As far as you can tell, it failed."}</span></div>`;
    case "closeMoxie": {
      const o = roll.outcome;
      if (!o || o.net === undefined) return undefined; // secret: the GM narrates
      const verdict = o.succeeded === undefined ? "" : o.succeeded ? " — success" : " — failure";
      return `<div class="fc-card">${head}<span>${String(o.net)} net success${o.net === 1 ? "" : "es"}${diff}${verdict}</span></div>`;
    }
    case "cancelRoll":
      return `<div class="fc-card">${head}<span>Roll cancelled.</span></div>`;
    default:
      return undefined;
  }
}

/**
 * Chat message data for a public event, or undefined. Foundry sends every ChatMessage to
 * every client (whispers are only hidden in the UI), so restricted events never become
 * ChatMessages: they go to their recipients by User#query (see `privateLine`).
 */
export function chatDataFor(
  event: GameEvent,
  users: readonly UserInfo[],
  systemId: string,
  characterName: (id: string) => string = () => "A Troubleshooter",
): Record<string, unknown> | undefined {
  if (event.audience.kind !== "all") return undefined;
  const nameOf = (id: string) => users.find((u) => u.id === id)?.name ?? "Unknown citizen";
  const card = (content: string | undefined, alias = "Friend Computer") =>
    content === undefined ? undefined : { content, whisper: [], speaker: { alias }, flags: { [systemId]: { eventId: event.id } } };
  switch (event.type) {
    case "rollUpdated":
      return card(rollStepHtml(event.change, event.roll, characterName(event.roll.characterId)));
    case "nodeRolled":
      return card(rollCardHtml(event.result, event.label), event.by.kind === "gm" ? "Friend Computer" : nameOf(event.by.playerId));
    case "noteSent":
    case "objectiveIssued":
    case "hookSent":
      return undefined; // always addressed to someone: delivered privately
    case "objectiveDelivered":
      return card(`<div class="fc-card"><strong>New objective${event.characterId !== undefined ? ` for ${escapeHtml(characterName(event.characterId))}` : " for the team"}</strong><span>${escapeHtml(event.text)}</span></div>`);
    case "eventRan":
      return card(`<div class="fc-card fc-event"><strong>${escapeHtml(event.title)}</strong><span>${escapeHtml(event.text).replace(/\n/g, "<br>")}</span></div>`);
    case "oracleAnswered":
    case "assistUpdated":
    case "eventsUpdated":
    case "missionUpdated":
    case "npcUpdated":
    case "debriefUpdated":
      return undefined;
    case "debriefFinished": {
      const s = event.summary;
      const rows = s.entries
        .map(
          (e) =>
            `<li>${escapeHtml(e.name)}${e.weekcycle ? " ★ Troubleshooter of the Weekcycle" : ""}${e.deadDead ? " (dead-dead)" : ""}: ${e.xp >= 0 ? "+" : ""}${String(e.xp)} XP, ${String(e.up)} UP</li>`,
        )
        .join("");
      return card(
        `<div class="fc-card fc-debrief"><strong>Debriefing: ${escapeHtml(s.title)}</strong><span>Mission objective ${s.missionMet ? "met" : "not met"}.</span><ul>${rows}</ul>${event.upgrades ? "<span>Spend Upgrade Points in your panel.</span>" : "<span>Upgrade Points are the score.</span>"}</div>`,
      );
    }
    case "missionIssued": {
      const b = event.briefing;
      const parts = b.sections.map((s) => `<p><em>${escapeHtml(s.title)}</em> — ${escapeHtml(s.text).replace(/\n/g, "<br>")}</p>`).join("");
      return card(`<div class="fc-card fc-briefing"><strong>${escapeHtml(b.title)}</strong>${parts}</div>`);
    }
    case "combatUpdated": {
      const c = event.combat;
      if (event.change === "endCombat") return card(`<div class="fc-card"><strong>Combat over.</strong></div>`);
      if (!c || (event.change !== "startCombat" && event.change !== "nextRound")) return undefined;
      const first = c.computerFirst ? `<span class="fc-attention">The Computer acts first.</span>` : "";
      return card(`<div class="fc-card"><strong>${event.change === "startCombat" ? "Combat!" : "Next round"}</strong><span>Round ${String(c.round)}</span>${first}</div>`);
    }
    case "accusationUpdated": {
      const a = event.accusation;
      const head = `${escapeHtml(characterName(a.accuserId))} accuses ${escapeHtml(characterName(a.accusedId))}: ${escapeHtml(a.charge)}`;
      const verdict: Record<typeof event.change, string> = {
        made: a.evidence ? `Evidence: ${escapeHtml(a.evidence)}` : "No evidence offered.",
        upheld: "The Computer agrees. Treason Star awarded.",
        backfired: "The Computer is not convinced. The star goes to the accuser.",
        dismissed: "Dismissed.",
      };
      return card(`<div class="fc-card"><strong>Accusation</strong><span>${head}</span><span>${verdict[event.change]}</span></div>`);
    }
    case "mapUpdated":
      return event.change === "moved"
        ? card(`<div class="fc-card"><strong>${escapeHtml(event.subsectorName ?? event.subsectorId)}</strong><span>Sector ${escapeHtml(event.sectorCode)}</span></div>`)
        : undefined;
    case "runUpdated": {
      const r = event.run;
      if (event.change === "phase" || event.change === "started") {
        return card(`<div class="fc-card"><strong>${escapeHtml(RUN_PHASE_LABELS[r.phase])}</strong><span>Mission ${String(r.number)}</span></div>`);
      }
      return undefined;
    }
    case "creationUpdated": {
      const p = event.pick;
      if (event.change === "drafted" && p) {
        const skill = (s: keyof typeof SKILL_LABELS) => escapeHtml(SKILL_LABELS[s]);
        const moved = p.receiverSkill !== p.skill ? ` (already rated ${skill(p.skill)})` : "";
        return card(
          `<div class="fc-card"><strong>Skill draft, round ${String(p.round)}</strong><span>${escapeHtml(nameOf(p.picker))} takes ${skill(p.skill)} +${String(p.round)}.</span><span>${escapeHtml(nameOf(p.receiver))} gets ${skill(p.receiverSkill)} −${String(p.round)}${moved}. Blame them.</span></div>`,
        );
      }
      if (event.change === "started") return card(`<div class="fc-card"><strong>Character creation begins.</strong><span>Open your Friend Computer panel.</span></div>`);
      if (event.change === "finished") return card(`<div class="fc-card"><strong>Your Troubleshooters are ready.</strong><span>Check your sheet.</span></div>`);
      return undefined;
    }
    case "powerUpdated":
    case "favourUpdated":
    case "characterChanged":
    case "draftCreated":
    case "draftDiscarded":
    case "autoPublishChanged":
      return undefined;
  }
}

/** A line for a player's private feed, for restricted events that reach players. */
export function privateLine(event: GameEvent, characterName: (id: string) => string, userName: (id: string) => string): string | undefined {
  if (event.audience.kind === "gm" || event.audience.kind === "all") return undefined;
  switch (event.type) {
    case "hookSent":
      return `A note for ${characterName(event.characterId)}: ${event.text}`;
    case "eventRan":
      return `${event.title}: ${event.text}`;
    case "objectiveIssued":
      return `Secret objectives for ${characterName(event.characterId)}: ${event.objectives.map((o) => `• ${o}`).join(" ")}`;
    case "noteSent": {
      const from = event.by.kind === "gm" ? "Friend Computer" : userName(event.by.playerId);
      return `Note from ${from} to ${event.to.map(userName).join(", ")}: ${event.text}`;
    }
    case "nodeRolled":
      return `${event.label ? `${event.label}: ` : ""}NODE ${String(event.result.node)} → ${String(event.result.successes)} success${event.result.successes === 1 ? "" : "es"}`;
    case "accusationUpdated":
      return `Your private report on ${characterName(event.accusation.accusedId)}: ${event.change}`;
    case "powerUpdated":
      return event.change === "used"
        ? `Power note passed: ${event.use.power} on ${event.use.target} (${String(event.use.moxie)} Moxie). Now perform your cover action: ${event.use.cover}`
        : `Your ${event.use.power}: ${event.note ?? "the GM has resolved it."}`;
    case "favourUpdated": {
      const f = event.favour;
      switch (event.change) {
        case "requested":
          return `Favour asked: ${f.request}`;
        case "priced":
          return `Favour priced at ${String(f.cost)} Moxie: accept or decline in your panel.`;
        case "accepted":
          return `Favour granted: ${f.request}`;
        case "declined":
          return `Favour declined: ${f.request}`;
        case "refused":
          return `Favour refused${event.reason ? `: ${event.reason}` : ""}.`;
      }
      return undefined;
    }
    default:
      return undefined; // roll steps arrive through the private view
  }
}

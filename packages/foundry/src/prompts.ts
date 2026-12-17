import {
  currentPicker,
  draftDone,
  missingFor,
  fullName,
  initiativeOrder,
  SKILL_LABELS,
  SKILLS,
  STAT_LABELS,
  STATS,
  UP_COST,
  type PlayerView,
  type PublicCharacter,
  type RollView,
} from "@friend-computer/core";
import { favourMenu } from "@friend-computer/content";
import { escapeHtml } from "./render.js";

/**
 * What a player needs to do about rolls in progress, from their view alone (D9: no rules
 * here; the engine re-checks everything). Pure, so the panel can be unit-tested.
 */
export type Prompt =
  | { readonly kind: "answer"; readonly roll: RollView }
  | { readonly kind: "gear"; readonly roll: RollView }
  | { readonly kind: "moxie"; readonly roll: RollView; readonly characterId: string; readonly inTurn: boolean }
  | { readonly kind: "wait"; readonly roll: RollView; readonly text: string };

export function promptsFor(view: PlayerView): Prompt[] {
  const mine = new Set(Object.keys(view.secrets)); // the host sends secrets only for owned characters
  const prompts: Prompt[] = [];
  for (const roll of view.rolls) {
    const own = mine.has(roll.characterId);
    switch (roll.phase) {
      case "requested":
        prompts.push(own ? { kind: "answer", roll } : { kind: "wait", roll, text: "Waiting for the roller to agree." });
        break;
      case "countered":
        prompts.push({ kind: "wait", roll, text: "Waiting for the GM to answer the counter-proposal." });
        break;
      case "agreed":
        prompts.push(own ? { kind: "gear", roll } : { kind: "wait", roll, text: "Waiting for the roller's gear." });
        break;
      case "awaitingOutcome":
        prompts.push({ kind: "wait", roll, text: "The GM rolled in secret. Waiting to hear how it went." });
        break;
      case "moxie": {
        const turn = roll.moxieOrder[roll.moxieTurn];
        if (turn !== undefined) {
          if (mine.has(turn)) prompts.push({ kind: "moxie", roll, characterId: turn, inTurn: true });
          else prompts.push({ kind: "wait", roll, text: "Waiting for another player's Moxie." });
        } else {
          // Open to anyone until the GM closes it (D20): one prompt per character I play.
          for (const id of mine) prompts.push({ kind: "moxie", roll, characterId: id, inTurn: false });
          if (mine.size === 0) prompts.push({ kind: "wait", roll, text: "Moxie window open." });
        }
        break;
      }
      case "resolved":
      case "cancelled":
        break;
    }
  }
  return prompts;
}

/** Something in the view waits on this player (a roll step or a priced favour). */
export function needsPlayer(view: PlayerView): boolean {
  return (
    promptsFor(view).some((p) => p.kind !== "wait") ||
    view.favours.some((f) => f.phase === "priced") ||
    creationNeedsMe(view) ||
    (view.debrief?.voting === true && view.debrief.myVote === undefined && view.characters.some((c) => c.owner === view.playerId))
  );
}

/** Creation is running and this player has something to do: a pick, or their seat is incomplete. */
export function creationNeedsMe(view: PlayerView): boolean {
  const c = view.creation;
  if (!c) return false;
  const seat = c.seats.find((s) => s.playerId === view.playerId);
  if (!seat) return false;
  const picker = currentPicker(c);
  // In a draft, Skills come only by turns, so they don't count as something to do now.
  const todo = missingFor(c, seat).filter((m) => c.mode === "free" || m !== "Skills");
  return (picker !== undefined && c.seats[picker]?.playerId === view.playerId) || todo.length > 0;
}

/** The creation section of the panel: my picks form, the draft (or my free ratings), and everyone's progress. */
export function creationHtml(view: PlayerView, userName: (id: string) => string): string {
  const c = view.creation;
  if (!c) return "";
  const seat = c.seats.find((s) => s.playerId === view.playerId);
  const t = c.tables;
  const rating = (v: number | undefined) => (v === undefined ? "" : `${v > 0 ? "+" : ""}${String(v)}`);
  const parts: string[] = [];
  const picker = currentPicker(c);
  const pickerSeat = picker !== undefined ? c.seats[picker] : undefined;
  const status =
    c.mode === "free"
      ? "Rate your own Skills: one each of +1…+5 and −1…−5. Guns stays +2."
      : draftDone(c)
        ? "The Skill draft is complete."
        : `Skill draft, round ${String(c.round)}: ${pickerSeat?.playerId === view.playerId ? "<strong>your pick</strong>" : `${escapeHtml(userName(pickerSeat?.playerId ?? ""))} picks`}. You pick a Skill at +${String(c.round)}; the next player clockwise takes it at −${String(c.round)}.`;
  parts.push(`<header><strong>Character creation</strong></header><p>${status}</p>`);

  if (seat) {
    const sel = (name: string, list: readonly { id: string; name: string }[], value: string | undefined, label: string) =>
      `<label>${label} <select name="${name}">${opts([["", "—"], ...list.map((x) => [x.id, x.name] as const)], value ?? "")}</select></label>`;
    const missing = missingFor(c, seat);
    parts.push(`<div class="fc-form fc-creation-details">
      <label>Clone name <input type="text" name="cname" maxlength="40" value="${escapeHtml(seat.name ?? "")}"></label>
      ${sel("serviceGroupId", t.serviceGroups, seat.serviceGroupId, "Service group (public)")}
      ${sel("societyId", t.societies, seat.societyId, "Secret society (secret)")}
      ${sel("powerId", t.powers, seat.powerId, "Mutant power (secret)")}
      <label>Violence button <input type="text" name="violenceButton" maxlength="500" value="${escapeHtml(seat.violenceButton ?? "")}"></label>
      <label>Treason button <input type="text" name="treasonButton" maxlength="500" value="${escapeHtml(seat.treasonButton ?? "")}"></label>
      <button type="button" data-action="fcCreationDetails">Save</button>
      <p class="fc-muted">${missing.length > 0 ? `Still needed: ${escapeHtml(missing.join(", "))}` : "All set. Waiting for the GM to finish."}</p></div>`);
    if (pickerSeat?.playerId === view.playerId) {
      const open = SKILLS.filter((s) => seat.skills[s] === undefined).map((s) => [s, SKILL_LABELS[s]] as const);
      parts.push(`<div class="fc-row fc-draft"><select name="draftSkill">${opts(open, open[0]?.[0] ?? "")}</select>
        <button type="button" data-action="fcDraft">Take +${String(c.round)}</button></div>`);
    }
    if (c.mode === "free") {
      const all = SKILLS.filter((s) => s !== "guns").map((s) => [s, SKILL_LABELS[s]] as const);
      const current = (v: number) => SKILLS.find((s) => seat.skills[s] === v) ?? "";
      const rows = [5, 4, 3, 2, 1, -1, -2, -3, -4, -5]
        .map((v) => `<label>${v > 0 ? "+" : "−"}${String(Math.abs(v))} <select name="free${String(v)}">${opts([["", "—"], ...all], current(v))}</select></label>`)
        .join("");
      parts.push(`<details class="fc-actions"${Object.keys(seat.skills).length === 11 ? "" : " open"}><summary>Your Skill ratings</summary><div class="fc-form fc-free">${rows}
        <button type="button" data-action="fcFreeSkills">Save ratings</button></div></details>`);
    }
  }
  const table = c.seats
    .map((s) => {
      const cells = SKILLS.map((k) => `<td>${rating(s.skills[k])}</td>`).join("");
      return `<tr${s.playerId === pickerSeat?.playerId ? ' class="fc-picking"' : ""}><th>${escapeHtml(s.name ?? userName(s.playerId))}</th>${cells}</tr>`;
    })
    .join("");
  parts.push(`<table class="fc-skills"><thead><tr><th></th>${SKILLS.map((k) => `<th title="${escapeHtml(SKILL_LABELS[k])}">${escapeHtml(SKILL_LABELS[k].slice(0, 4))}</th>`).join("")}</tr></thead><tbody>${table}</tbody></table>`);
  return `<section class="fc-prompt fc-creation">${parts.join("")}</section>`;
}

/**
 * The rest of the panel: combat, open requests, the player's own actions (accuse, mutant
 * power, favour) and private messages. All dynamic text escaped.
 */
export function extrasHtml(view: PlayerView, feed: readonly string[]): string {
  const mine = view.characters.filter((c) => view.secrets[c.id] !== undefined);
  const nameOf = (id: string) => {
    const c = view.characters.find((x) => x.id === id);
    return c ? fullName(c) : "Unknown citizen";
  };
  const parts: string[] = [];

  const combat = view.combat;
  if (combat) {
    const chars = Object.fromEntries(view.characters.map((c) => [c.id, c]));
    const groups = initiativeOrder(combat, chars)
      .map((g) => {
        const who = g.combatantIds
          .map((id) => {
            const k = combat.combatants.find((x) => x.id === id);
            if (!k) return "";
            const own = k.characterId !== undefined && view.secrets[k.characterId] !== undefined;
            const label = `${escapeHtml(k.name)}${k.bump > 0 ? ` (+${String(k.bump)})` : ""}`;
            if (!own) return label;
            return `${label} <input type="number" name="bump" min="0" max="5" value="${String(k.bump)}" title="Bump: act earlier, −1 NODE per step">
              <button type="button" data-action="fcBump" data-combatant="${escapeHtml(k.id)}">Bump</button>`;
          })
          .join(" · ");
        return `<li><strong>${escapeHtml(g.label)}</strong>: ${who}</li>`;
      })
      .join("");
    parts.push(`<section class="fc-prompt fc-combat"><header><strong>Combat — round ${String(combat.round)}</strong>${combat.computerFirst ? " · the Computer acts first" : ""}</header><ol>${groups}</ol></section>`);
  }

  for (const f of view.favours) {
    const head = `<header><strong>Favour</strong> for ${escapeHtml(nameOf(f.characterId))}: ${escapeHtml(f.request)}</header>`;
    parts.push(
      f.phase === "priced"
        ? `<section class="fc-prompt" data-favour="${String(f.id)}">${head}<p>Price: ${String(f.cost)} Moxie.</p>
            <div class="fc-row"><button type="button" data-action="fcFavourAccept" data-favour="${String(f.id)}">Pay</button>
            <button type="button" data-action="fcFavourDecline" data-favour="${String(f.id)}">Decline</button></div></section>`
        : `<section class="fc-prompt fc-waiting">${head}<p><em>Waiting for the GM to name a price.</em></p></section>`,
    );
  }
  for (const u of view.powerUses) {
    parts.push(`<section class="fc-prompt fc-waiting"><header><strong>${escapeHtml(u.power)}</strong> on ${escapeHtml(u.target)}</header>
      <p><em>Note passed (${String(u.moxie)} Moxie). Perform your cover action: ${escapeHtml(u.cover)}</em></p></section>`);
  }
  for (const a of view.accusations) {
    parts.push(`<section class="fc-prompt fc-waiting"><header><strong>Accusation</strong>${a.private ? " (private report)" : ""}</header>
      <p>${escapeHtml(nameOf(a.accuserId))} accuses ${escapeHtml(nameOf(a.accusedId))}: ${escapeHtml(a.charge)}</p><p><em>The Computer is considering.</em></p></section>`);
  }

  if (mine.length > 0) {
    const meOpts = mine.map((c) => [c.id, fullName(c)] as const);
    const others = view.characters.filter((c) => view.secrets[c.id] === undefined).map((c) => [c.id, fullName(c)] as const);
    const me = `<label>As <select name="me">${opts(meOpts, meOpts[0]?.[0] ?? "")}</select></label>`;
    const power = mine.find((c) => view.secrets[c.id]?.mutantPower);
    parts.push(`<details class="fc-actions"><summary>Accuse a traitor</summary><div class="fc-form">${me}
      <label>Accused <select name="accused">${opts(others, others[0]?.[0] ?? "")}</select></label>
      <label>Charge <input type="text" name="charge" maxlength="300"></label>
      <label>Evidence <input type="text" name="evidence" maxlength="1000" placeholder="Without evidence it may backfire"></label>
      <label class="fc-inline"><input type="checkbox" name="private"> Report privately to the Computer</label>
      <button type="button" data-action="fcAccuse">Accuse</button></div></details>`);
    if (power) {
      parts.push(`<details class="fc-actions"><summary>Use your mutant power (${escapeHtml(view.secrets[power.id]?.mutantPower ?? "")})</summary><div class="fc-form">
        <input type="hidden" name="me" value="${escapeHtml(power.id)}">
        <label>Target <input type="text" name="target" maxlength="200"></label>
        <label>Moxie (1–5) <input type="number" name="moxie" min="1" max="5" value="1"></label>
        <label>Cover action (announce it aloud; it always fails) <input type="text" name="cover" maxlength="300"></label>
        <button type="button" data-action="fcPower">Pass the note</button></div></details>`);
    }
    parts.push(`<details class="fc-actions"><summary>Ask for a favour</summary><div class="fc-form">${me}
      ${favourMenuSelect(view, mine)}
      <p class="fc-muted">…or ask for something else:</p>
      <label>From <select name="source"><option value="serviceGroup">Service group</option><option value="secretSociety">Secret society</option></select></label>
      <label>Request <input type="text" name="request" maxlength="300"></label>
      <button type="button" data-action="fcFavour">Ask</button>
      <p class="fc-muted">The GM names the price, and may say no.</p></div></details>`);
  }

  const debrief = view.debrief;
  if (debrief && mine.length > 0) {
    if (debrief.voting) {
      const others = view.characters.filter((c) => c.owner !== view.playerId).map((c) => [c.id, fullName(c)] as const);
      const voted = debrief.myVote !== undefined ? `<p>You voted for ${escapeHtml(nameOf(debrief.myVote))}. You can change your vote until the GM closes it.</p>` : "";
      parts.push(`<section class="fc-prompt fc-form fc-vote"><header><strong>Troubleshooter of the Weekcycle</strong></header>
        <p>Vote for the Troubleshooter (not yourself) who did most to reach the objective. Bribery is encouraged.</p>${voted}
        <div class="fc-row"><select name="vote">${opts(others, debrief.myVote ?? others[0]?.[0] ?? "")}</select>
        <button type="button" data-action="fcVote">Vote</button></div></section>`);
    }
    if (debrief.finished && debrief.upgrades) {
      const buys = [
        ["clone", `Extra clone (${String(UP_COST.clone)} UP)`] as const,
        ...STATS.map((s) => [`stat:${s}`, `${STAT_LABELS[s]} +1 (${String(UP_COST.stat)} UP)`] as const),
        ...SKILLS.map((s) => [`skill:${s}`, `${SKILL_LABELS[s]} +1 (${String(UP_COST.skill)} UP)`] as const),
      ];
      for (const c of mine.filter((x) => (x.upgradePoints ?? 0) > 0)) {
        parts.push(`<section class="fc-prompt fc-form fc-upgrade" data-character="${escapeHtml(c.id)}"><header><strong>${escapeHtml(fullName(c))}: ${String(c.upgradePoints ?? 0)} Upgrade Points</strong></header>
          <p>Spend them now or save them; they can only be spent at debriefing.</p>
          <div class="fc-row"><select name="buy">${opts(buys, "clone")}</select><button type="button" data-action="fcUpgrade">Spend</button></div></section>`);
      }
    }
  }

  if (feed.length > 0) {
    parts.push(`<section class="fc-feed"><header><strong>Private messages</strong></header><ul>${feed.map((l) => `<li>${escapeHtml(l)}</li>`).join("")}</ul></section>`);
  }
  return parts.join("");
}

const opts = (pairs: readonly (readonly [string, string])[], selected: string) =>
  pairs.map(([v, l]) => `<option value="${escapeHtml(v)}"${v === selected ? " selected" : ""}>${escapeHtml(l)}</option>`).join("");

function terms(r: RollView): string {
  return `${STAT_LABELS[r.terms.stat]} + ${SKILL_LABELS[r.terms.skill]}${r.terms.secret ? " (secret: the GM rolls)" : ""}`;
}

function diceHtml(r: RollView): string {
  if (!r.dice) return r.terms.secret ? "<p><em>The GM rolled. You don't see the dice.</em></p>" : "";
  const faces = r.dice.faces
    .map((f, i) => {
      const hit = (f >= 5) !== r.dice?.flipped[i];
      const cls = ["fc-die", hit ? "hit" : "", r.dice?.flipped[i] ? "flipped" : "", i === (r.dice?.faces.length ?? 0) - 1 ? "computer" : ""];
      return `<span class="${cls.filter(Boolean).join(" ")}">${String(f)}</span>`;
    })
    .join("");
  const net = r.outcome?.net !== undefined ? ` → ${String(r.outcome.net)} net success${r.outcome.net === 1 ? "" : "es"}` : "";
  return `<p class="fc-dice">${faces}${net}</p>`;
}

/** HTML for the roll panel. All dynamic text is escaped. */
export function panelHtml(view: PlayerView, prompts: readonly Prompt[]): string {
  if (prompts.length === 0) return `<p class="fc-empty">No rolls need you right now.</p>`;
  const nameOf = (id: string) => {
    const c: PublicCharacter | undefined = view.characters.find((x) => x.id === id);
    return c ? fullName(c) : "Unknown citizen";
  };
  return prompts
    .map((p) => {
      const r = p.roll;
      const head = `<header><strong>${escapeHtml(nameOf(r.characterId))}</strong>: ${escapeHtml(r.action)}</header>
        <p>${escapeHtml(terms(r))}${r.difficulty !== undefined ? ` · DIFF ${String(r.difficulty)}` : " · DIFF hidden"}</p>`;
      const data = `data-roll="${String(r.id)}"`;
      switch (p.kind) {
        case "answer":
          return `<section class="fc-prompt" ${data}>${head}
            <div class="fc-row"><button type="button" data-action="fcAccept" ${data}>Accept</button></div>
            <details><summary>Argue for a different roll</summary>
              <label>Stat <select name="stat">${opts(STATS.map((s) => [s, STAT_LABELS[s]]), r.terms.stat)}</select></label>
              <label>Skill <select name="skill">${opts(SKILLS.map((s) => [s, SKILL_LABELS[s]]), r.terms.skill)}</select></label>
              <label class="fc-inline"><input type="checkbox" name="secret"${r.terms.secret ? " checked" : ""}> Secret roll</label>
              <label>Why? <input type="text" name="reason" maxlength="300" placeholder="My character is a trained…"></label>
              <button type="button" data-action="fcCounter" ${data}>Propose</button>
            </details></section>`;
        case "gear": {
          const c = view.characters.find((x) => x.id === r.characterId);
          const own = [...(c?.gear ?? []), ...(view.secrets[r.characterId]?.treasonousGear ?? [])].filter((g) => g.kind !== "armour");
          const boxes = own
            .map((g) => `<label class="fc-inline"><input type="checkbox" name="gear" value="${escapeHtml(g.id)}"> ${escapeHtml(g.name)} (+${String(g.level)})</label>`)
            .join("");
          return `<section class="fc-prompt" ${data}>${head}
            <p>Add any equipment, then roll.</p>${boxes || "<p><em>No usable gear.</em></p>"}
            <div class="fc-row"><button type="button" data-action="fcRoll" ${data}>${r.terms.secret ? "Hand the dice to the GM" : "Roll"}</button></div></section>`;
        }
        case "moxie": {
          const who = escapeHtml(nameOf(p.characterId));
          const blind = r.terms.secret ? `<p><em>You were told: ${r.perceived === "success" ? "it seemed to work" : "it seemed to fail"}. Spending is blind.</em></p>` : "";
          return `<section class="fc-prompt" ${data} data-character="${escapeHtml(p.characterId)}">${head}${diceHtml(r)}${blind}
            <p>${p.inTurn ? "Your turn to spend Moxie" : "Moxie is open"} as ${who}.</p>
            <div class="fc-row">
              <input type="number" name="count" value="1" min="1" max="5">
              <button type="button" data-action="fcMoxie" data-direction="help" ${data}>Help (flip failures)</button>
              <button type="button" data-action="fcMoxie" data-direction="hinder" ${data}>Hinder (flip successes)</button>
              ${p.inTurn ? `<button type="button" data-action="fcPass" ${data}>Pass</button>` : ""}
            </div></section>`;
        }
        case "wait":
          return `<section class="fc-prompt fc-waiting" ${data}>${head}${diceHtml(r)}<p><em>${escapeHtml(p.text)}</em></p></section>`;
      }
    })
    .join("");
}

/**
 * Typical favours (M3.6, pp. 84–103) from each of the player's Troubleshooters' service group
 * and secret society. Each option carries its source, cost and character for the request.
 */
export function favourMenuSelect(view: PlayerView, mine: readonly PublicCharacter[]): string {
  const groups = mine.flatMap((c) => {
    const who = mine.length > 1 ? `${c.name}: ` : "";
    const menu = (source: "serviceGroup" | "secretSociety", label: string | undefined) => {
      const items = favourMenu(source, label);
      if (items.length === 0 || label === undefined) return "";
      const options = items
        .map((o) => `<option value="${escapeHtml(o.text)}" data-source="${source}" data-cost="${String(o.cost)}" data-character="${escapeHtml(c.id)}">${String(o.cost)} Moxie — ${escapeHtml(o.text)}</option>`)
        .join("");
      return `<optgroup label="${escapeHtml(`${who}${label}`)}">${options}</optgroup>`;
    };
    return [menu("serviceGroup", c.serviceGroup), menu("secretSociety", view.secrets[c.id]?.society)];
  });
  const body = groups.join("");
  return body === "" ? "" : `<label>Typical favours <select name="menu"><option value="">— pick one —</option>${body}</select></label>`;
}

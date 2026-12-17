import {
  EVENT_KIND_LABELS,
  EVENT_KINDS,
  flagName,
  fullName,
  pendingObjectives,
  secretIds,
  TRIGGERS,
  WOUNDS,
  type EventCard,
  type EventKind,
  type Floor,
  type GameState,
  type GmView,
  type WhereRequest,
  type Wound,
} from "@friend-computer/core";
import type { Buttons } from "./gm-panel.js";
import { escapeHtml } from "./render.js";

/**
 * The GM panel's Events, Beats, Team and Map tabs (M3.5 Phase C): what the GM does with
 * events, beats, the team's numbers and the team's floor during play. Pure HTML; buttons
 * carry their actions.
 */

const GM = { kind: "gm" } as const;
const e = escapeHtml;
const opt = (value: string, label: string, selected = false) => `<option value="${e(value)}"${selected ? " selected" : ""}>${e(label)}</option>`;
const currentFloor = (s: GameState): Floor | undefined => s.sector?.subsectors.find((x) => x.id === s.sector?.current)?.floor;

// --- Events ---------------------------------------------------------------------------------------------

export function whereRequest(value: string): WhereRequest {
  if (value === "floor" || value === "anywhere" || value === "duct" || value === "hall" || value === "room") return { at: value };
  if (value.startsWith("room:")) return { at: "room", id: value.slice(5) };
  return { at: "hall", id: value.slice(5) };
}

function eventCard(b: Buttons, s: GameState, card: EventCard, opts: { drawn?: boolean } = {}): string {
  const owned = Object.values(s.characters).filter((c) => c.owner !== undefined);
  const to = `<select name="to" aria-label="Players' line goes to">${opt("", "Everyone", !card.private)}${owned.map((c) => opt(c.id, `Only ${c.name}'s player`, card.private && card.characterId === c.id)).join("")}</select>`;
  const save = b.html({
    label: "Save text",
    fill: (r) => {
      const who = r.value("to");
      return { type: "editEvent", by: GM, eventId: card.id, gm: r.value("gm"), players: r.value("players"), ...(who === "" ? { private: false } : { characterId: who, private: true }) };
    },
  });
  const objective = card.objectiveSlotId !== undefined ? s.mission?.slots.find((x) => x.id === card.objectiveSlotId) : undefined;
  const buttons = [
    b.html({ label: "Run it", primary: true, action: { type: "runEvent", by: GM, eventId: card.id } }),
    b.html({ label: "Re-roll", action: { type: "rerollEvent", by: GM, eventId: card.id } }),
    opts.drawn === true ? b.html({ label: "Pick from 3", action: { type: "offerEvents", by: GM, eventId: card.id } }) : "",
    b.html({ label: "Discard", action: { type: "discardEvent", by: GM, eventId: card.id } }),
  ].join("");
  const trigger = card.trigger ? `<div class="fc-muted">Prepared because of ${e(card.trigger.kind.replace(/_/g, " "))}; stays until ${e(TRIGGERS[card.trigger.kind].moot)}.</div>` : "";
  return `<li class="fc-event" data-form="event-${e(card.id)}" data-event="${e(card.id)}"><div><strong>${e(card.title)}</strong> <span class="fc-muted">${e(EVENT_KIND_LABELS[card.kind])} · ${e(card.where.label)}${card.ai ? " · AI draft" : ""}</span></div>${trigger}
    <textarea name="gm" rows="3" aria-label="GM text">${e(card.gm)}</textarea>
    <label>Players' line ${to}</label><textarea name="players" rows="2" aria-label="Players' line" placeholder="No players' line: narrate it yourself.">${e(card.players ?? "")}</textarea>
    ${objective ? `<div class="fc-muted">${objective.delivered === true ? "✓ delivered" : "Running it delivers"}: ${e(objective.title)}</div>` : ""}
    <div class="fc-actions">${buttons}${save}</div></li>`;
}

export function eventsHtml(b: Buttons, view: GmView): string {
  const s = view.state;
  const ev = s.events;
  const floor = currentFloor(s);
  const where = [
    opt("floor", "Somewhere on this floor", true),
    opt("hall", "A hallway"),
    opt("room", "A room"),
    opt("duct", "In the ducts"),
    opt("anywhere", "Anywhere"),
    ...(floor?.rooms.filter((r) => !r.secret).map((r) => opt(`room:${r.id}`, `Room: ${r.name}`)) ?? []),
  ].join("");
  const kinds = EVENT_KINDS.map((k) => `<label class="fc-inline"><input type="checkbox" name="kinds" value="${k}" checked> ${e(EVENT_KIND_LABELS[k])}</label>`).join(" ");
  const draw = b.html({
    label: "Random event",
    primary: true,
    fill: (r) => {
      const picked = r.all("kinds") as EventKind[];
      return { type: "drawEvent", by: GM, where: whereRequest(r.value("where")), ...(picked.length < EVENT_KINDS.length && { kinds: picked }) };
    },
  });
  const options = (ev.options ?? []).map((o, i) => `<li><strong>${e(o.title)}:</strong> ${e(o.gm)} ${b.html({ label: "Use", action: { type: "pickEvent", by: GM, index: i } })}</li>`);
  const queued = ev.queued.filter((q) => !q.trigger || TRIGGERS[q.trigger.kind].area !== "rulings");
  const sub = s.sector?.current;
  const stocked = sub !== undefined ? (ev.stocked[sub] ?? []).filter((x) => x.ran !== true) : [];
  return [
    ev.pack ? `<div data-form="draw"><label>Where <select name="where">${where}</select></label><div>${kinds}</div><div class="fc-actions">${draw}</div></div>` : `<p class="fc-muted">No event pack loaded yet (the console's Events panel loads it).</p>`,
    `<h3>Drawn</h3>`,
    ev.drawn ? `<ul class="fc-events">${eventCard(b, s, ev.drawn, { drawn: true })}</ul>` : `<p class="fc-muted">Nothing drawn. Players see nothing until you run an event.</p>`,
    options.length > 0 ? `<ol class="fc-options">${options.join("")}</ol>` : "",
    queued.length > 0 ? `<h3>Waiting to run (${String(queued.length)})</h3><ul class="fc-events">${queued.map((q) => eventCard(b, s, q)).join("")}</ul>` : "",
    sub !== undefined ? `<details class="fc-stocked"><summary>Stocked on this floor (${String(stocked.length)} waiting)</summary><ul class="fc-events">${stocked.map((x) => eventCard(b, s, x)).join("")}</ul></details>` : "",
    `<p class="fc-muted">${String(ev.log.length)} events run this mission.</p>`,
  ].join("");
}

// --- Beats ----------------------------------------------------------------------------------------------

export function beatsHtml(b: Buttons, view: GmView): string {
  const s = view.state;
  const m = s.mission;
  if (!m) return `<p class="fc-muted">No mission yet.</p>`;
  const beats = m.beats ?? [];
  if (beats.length === 0) return `<p class="fc-muted">This mission has no beats.</p><div class="fc-actions">${b.html({ label: "Outline beats", primary: true, action: { type: "generateBeats", by: GM } })}</div>`;
  const at = m.currentBeat ?? 0;
  const timing = view.feed.reports.find((r) => r.id === "beat");
  const next = beats[at + 1];
  const rows = beats.map((x, i) => {
    const state = i < at ? "fc-done" : i === at ? "fc-current" : "";
    const prepared = x.prepared ? `<div class="fc-muted">Prepared: ${e(x.prepared.title)}</div>` : "";
    const prep = i > at ? b.html({ label: x.prepared ? "Re-roll its event" : "Prepare an event", action: { type: "prepareBeat", by: GM, beatId: x.id } }) : "";
    return `<li class="fc-beat ${state}" data-beat="${e(x.id)}"><div><strong>${String(i + 1)}. ${e(x.title)}</strong> <span class="fc-muted">${String(x.minutes)} min${x.place ? ` · ${e(x.place.label)}` : ""}</span></div>${x.notes !== "" ? `<div>${e(x.notes)}</div>` : ""}${prepared}${prep !== "" ? `<div class="fc-actions">${prep}</div>` : ""}</li>`;
  });
  return [
    timing ? `<p><strong>${e(timing.text)}</strong></p>` : "",
    next ? `<div class="fc-actions">${b.html({ label: `Advance to "${next.title}"`, primary: true, action: { type: "advanceBeat", by: GM } })}</div>` : `<p class="fc-muted">Last beat.</p>`,
    `<ol class="fc-beats">${rows.join("")}</ol>`,
  ].join("");
}

// --- Team -----------------------------------------------------------------------------------------------

export function teamHtml(b: Buttons, view: GmView): string {
  const s = view.state;
  const chars = Object.values(s.characters);
  if (chars.length === 0) return `<p class="fc-muted">No Troubleshooters yet.</p>`;
  const pending = pendingObjectives(s);
  const cards = chars.map((c) => {
    const wounds = WOUNDS.filter((w) => c.wounds[w]);
    const status = [
      c.wounds.dead ? (c.clonesRemaining > 0 ? "DEAD (new clone available)" : "DEAD-DEAD") : wounds.length > 0 ? wounds.join(", ") : "Fine",
      `Moxie ${String(c.moxie)}`,
      `${String(c.treasonStars)}★ ${flagName(c.treasonStars)}`,
      `XP ${String(c.xp)}`,
      `clones ${String(c.clonesRemaining)}`,
    ].join(" · ");
    const why = (r: { value(n: string): string }) => (r.value("reason").trim() === "" ? {} : { reason: r.value("reason").trim() });
    const delta = (type: "adjustMoxie" | "adjustTreason", n: number, label: string) => b.html({ label, fill: (r) => ({ type, by: GM, characterId: c.id, delta: n, ...why(r) }) });
    const mine = pending.filter((p) => p.characterId === c.id || p.characterId === undefined);
    const objectives = mine
      .map((p) => `<li>${e(p.title)}: ${e(p.value)} ${b.html({ label: "Deliver now", action: { type: "deliverObjective", by: GM, slotId: p.id } })}${b.html({ label: "Via an event", action: { type: "drawEvent", by: GM, where: { at: "floor" }, objectiveSlotId: p.id } })}</li>`)
      .join("");
    return `<li class="fc-member" data-form="team-${e(c.id)}"><div><strong>${e(fullName(c))}</strong>${c.owner === undefined ? ' <span class="fc-muted">(GM-controlled)</span>' : ""}</div><div class="fc-muted">${e(status)}</div>
      <input type="text" name="reason" maxlength="300" placeholder="reason (optional, logged)" aria-label="Reason">
      <div class="fc-actions">Wound <select name="wound">${opt("generic", "generic")}${WOUNDS.map((w) => opt(w, w)).join("")}</select>${b.html({ label: "Apply", fill: (r) => ({ type: "applyWound", by: GM, characterId: c.id, wound: r.value("wound") as Wound | "generic", ...why(r) }) })}${b.html({ label: "Heal 1", fill: (r) => ({ type: "healWounds", by: GM, characterId: c.id, count: 1, ...why(r) }) })}</div>
      <div class="fc-actions">${delta("adjustMoxie", -1, "Moxie −1")}${delta("adjustMoxie", 1, "Moxie +1")}${delta("adjustTreason", -1, "Flag −1")}${delta("adjustTreason", 1, "Flag +1")}</div>
      <div class="fc-actions">XP <input type="number" name="xp" value="100" min="1" step="50">${b.html({ label: "Award", fill: (r) => ({ type: "adjustXp", by: GM, characterId: c.id, delta: Number(r.value("xp")), ...why(r) }) })}${b.html({ label: "Fine", fill: (r) => ({ type: "adjustXp", by: GM, characterId: c.id, delta: -Number(r.value("xp")), ...why(r) }) })}</div>
      ${objectives !== "" ? `<div>Still to find:</div><ul>${objectives}</ul>` : ""}</li>`;
  });
  return `<ul class="fc-team">${cards.join("")}</ul><p class="fc-muted">Corrections, equipment and creation stay in the console.</p>`;
}

// --- Map ------------------------------------------------------------------------------------------------

export function mapHtml(b: Buttons, view: GmView): string {
  const s = view.state;
  const sector = s.sector;
  if (!sector) return `<p class="fc-muted">No sector yet.</p>`;
  const here = sector.subsectors.find((x) => x.id === sector.current);
  const subs = sector.fullScale
    ? `<p class="fc-muted">Full scale: move the team from the console's sector map.</p>`
    : `<ul class="fc-subsectors">${sector.subsectors
        .map((x) => `<li${x.id === sector.current ? ' class="fc-current"' : ""}><strong>${e(x.name)}</strong> <span class="fc-muted">${x.links.map((l) => `${l.kind} → ${l.to}`).join(", ")}${x.floor ? "" : " (not generated)"}</span> ${x.id === sector.current ? "(the team is here)" : b.html({ label: "Team goes here", action: { type: "goToSubsector", by: GM, subsectorId: x.id } })}</li>`)
        .join("")}</ul>`;
  const floor = here?.floor;
  let secrets = "";
  if (here && floor) {
    const name = (id: string) => floor.rooms.find((r) => r.id === id)?.name ?? id;
    const describe = (id: string) => {
      const room = floor.rooms.find((r) => r.id === id);
      if (room) return `Secret room: ${room.name}`;
      const hall = floor.hallways.find((x) => x.id === id);
      if (hall) return `Secret passage from ${name(hall.from)}`;
      const duct = floor.ducts.find((d) => d.id === id);
      if (duct) return `Duct ${name(duct.from)} ↔ ${name(duct.to)}`;
      return `Secret door ${id}`;
    };
    const ids = [...secretIds(floor)];
    secrets = `<h3>Secrets on this floor (${String(floor.revealed.length)} of ${String(ids.length)} shown)</h3><ul>${ids
      .map((id) => {
        const shown = floor.revealed.includes(id);
        return `<li>${shown ? "👁 " : ""}${e(describe(id))} ${b.html({ label: shown ? "Hide again" : "Show players", action: { type: "revealMapFeature", by: GM, subsectorId: here.id, featureId: id, revealed: !shown } })}</li>`;
      })
      .join("")}</ul>`;
  }
  return `<p><strong>Sector ${e(sector.code)}${here ? `, ${e(here.name)}` : ""}</strong></p>${subs}${secrets}`;
}

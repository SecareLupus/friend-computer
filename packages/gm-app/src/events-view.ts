import { PERFECT_EDITION_EVENTS } from "@friend-computer/content";
import { EVENT_KIND_LABELS, EVENT_KINDS, type Action, type EventCard, type EventKind, type Floor, type GameState, type WhereRequest } from "@friend-computer/core";
import { h, options } from "./dom.js";
import { npcTables } from "./npc-view.js";

/** The console's Events panel (M2.5, D23): draw, re-roll, pick from 3, edit, run; stocked floors. */

const GM = { kind: "gm" } as const;
const ui: { where: string; kinds: Set<EventKind>; open: string; packSent: boolean } = { where: "floor", kinds: new Set(EVENT_KINDS), open: "", packSent: false };

/** Open a stocked event's card (from a map marker). */
export function openEvent(id: string): void {
  ui.open = id;
  const card = document.querySelector(`#events [data-event="${CSS.escape(id)}"]`);
  const details = card?.closest("details");
  if (details) details.open = true;
  card?.scrollIntoView({ block: "nearest" });
}

function whereRequest(value: string): WhereRequest {
  if (value === "floor" || value === "anywhere" || value === "duct") return { at: value };
  if (value === "hall") return { at: "hall" };
  if (value === "room") return { at: "room" };
  if (value.startsWith("room:")) return { at: "room", id: value.slice(5) };
  return { at: "hall", id: value.slice(5) };
}

function whereOptions(state: GameState): [string, string][] {
  const sector = state.sector;
  const floor = sector?.subsectors.find((s) => s.id === sector.current)?.floor;
  const out: [string, string][] = [
    ["floor", "Somewhere on this floor (half hallways)"],
    ["hall", "A hallway"],
    ["room", "A room"],
    ["duct", "In the ducts"],
    ["anywhere", "Anywhere"],
  ];
  for (const r of floor?.rooms.filter((x) => !x.secret) ?? []) out.push([`room:${r.id}`, `Room: ${r.name}`]);
  return out;
}

/** Where to draw a stocked event's marker: a room's corner, or the hallway cell nearest the middle of its two rooms. */
export function markerAt(floor: Floor, card: EventCard): [number, number] | undefined {
  const w = card.where;
  if (w.kind === "room") {
    const r = floor.rooms.find((x) => x.id === w.id);
    return r ? [r.x + r.w - 1, r.y] : undefined;
  }
  if (w.kind !== "hall") return undefined;
  const hall = floor.hallways.find((x) => x.id === w.id);
  const a = floor.rooms.find((r) => r.id === hall?.from);
  const b = floor.rooms.find((r) => r.id === hall?.to);
  if (!a || !b) return undefined;
  const mx = (a.x + a.w / 2 + b.x + b.w / 2) / 2;
  const my = (a.y + a.h / 2 + b.y + b.h / 2) / 2;
  let best: [number, number] | undefined;
  let bestD = Infinity;
  floor.rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      if (row[x] !== ".") continue;
      const d = (x - mx) ** 2 + (y - my) ** 2;
      if (d < bestD) {
        bestD = d;
        best = [x, y];
      }
    }
  });
  return best;
}

const KIND_ICON: Record<EventKind, string> = { ambient: "~", obstacle: "▦", threat: "!", opportunity: "+", computer: "◉" };

function npcButton(card: EventCard, submit: (a: Action) => void): HTMLElement {
  const roleId = card.npcRoleId ?? "";
  return h(
    "button",
    { type: "button", onclick: () => submit({ type: "generateNpc", by: GM, kind: "nobody", tables: npcTables(), roleId, ...(card.where.kind === "room" && { roomTypeId: card.where.typeId }) }) },
    "Meet the NPC (then Start combat from the NPC list)",
  );
}

export function eventCard(state: GameState, card: EventCard, submit: (a: Action) => void, stocked: boolean): HTMLElement {
  const gmText = h("textarea", { rows: 3, "aria-label": `${card.title}: GM text` }, card.gm);
  gmText.addEventListener("change", () => submit({ type: "editEvent", by: GM, eventId: card.id, gm: gmText.value }));
  const players = h("textarea", { rows: 2, "aria-label": `${card.title}: players' line`, placeholder: "No players' line: narrate it yourself." }, card.players ?? "");
  players.addEventListener("change", () => submit({ type: "editEvent", by: GM, eventId: card.id, players: players.value }));
  const owned = Object.values(state.characters).filter((c) => c.owner !== undefined);
  const to = h(
    "select",
    { "aria-label": `${card.title}: send to` },
    ...options([["", "Everyone"], ...owned.map((c): [string, string] => [c.id, `Only ${c.name}'s player`])], card.private ? (card.characterId ?? "") : ""),
  );
  to.addEventListener("change", () =>
    submit(to.value === "" ? { type: "editEvent", by: GM, eventId: card.id, private: false } : { type: "editEvent", by: GM, eventId: card.id, characterId: to.value, private: true }),
  );
  const objective = card.objectiveSlotId !== undefined ? state.mission?.slots.find((s) => s.id === card.objectiveSlotId) : undefined;
  const ran = card.ran === true;
  return h(
    "li",
    { class: `slot event${ran ? " ran" : ""}`, "data-event": card.id },
    h(
      "div",
      { class: "slot-head" },
      h("strong", {}, `${KIND_ICON[card.kind]} ${card.title}`),
      h("span", { class: "meta" }, `${EVENT_KIND_LABELS[card.kind]} · ${card.where.label}${card.ai ? " · AI draft" : ""}${ran ? " · ✓ run" : ""}`),
      ran ? "" : h("button", { type: "button", class: "primary", onclick: () => submit({ type: "runEvent", by: GM, eventId: card.id }) }, "Run it"),
      ran ? "" : h("button", { type: "button", onclick: () => submit({ type: "rerollEvent", by: GM, eventId: card.id }) }, "Re-roll"),
      ran || stocked ? "" : h("button", { type: "button", onclick: () => submit({ type: "offerEvents", by: GM, eventId: card.id }) }, "Pick from 3"),
      h("button", { type: "button", onclick: () => submit({ type: "discardEvent", by: GM, eventId: card.id }) }, "Discard"),
    ),
    gmText,
    h("label", { class: "inline" }, "Players' line ", to),
    players,
    h(
      "div",
      { class: "actions" },
      card.npcRoleId !== undefined
        ? npcButton(card, submit)
        : "",
      objective
        ? objective.delivered === true
          ? h("span", { class: "meta" }, `✓ delivered: ${objective.title}`)
          : h("span", { class: "meta" }, `Running it delivers: ${objective.title}`)
        : "",
    ),
  );
}

/** Write an event by hand (D24): placed in a room or hallway on the team's floor, or unplaced. */
function writeForm(state: GameState, submit: (a: Action) => void): HTMLElement {
  const sector = state.sector;
  const floor = sector?.subsectors.find((s) => s.id === sector.current)?.floor;
  const name = (id: string) => floor?.rooms.find((r) => r.id === id)?.name ?? id;
  const places: [string, string][] = [
    ["", "Unplaced: run it whenever"],
    ...(floor?.rooms ?? []).filter((r) => !r.secret).map((r): [string, string] => [`room:${r.id}`, `In the ${r.name}`]),
    ...(floor?.hallways ?? []).filter((x) => !x.secret).map((x): [string, string] => [`hall:${x.id}`, `${x.kind} hallway, ${name(x.from)} – ${name(x.to)}`]),
  ];
  const title = h("input", { type: "text", required: true, placeholder: "Title", "aria-label": "New event title" });
  const kind = h("select", { "aria-label": "New event kind" }, ...options(EVENT_KINDS.map((k): [string, string] => [k, EVENT_KIND_LABELS[k]]), "obstacle"));
  const place = h("select", { "aria-label": "New event place" }, ...options(places));
  const gm = h("textarea", { rows: 3, required: true, placeholder: "What happens (for you)", "aria-label": "New event GM text" });
  const players = h("textarea", { rows: 2, placeholder: "What players are told when you run it (optional)", "aria-label": "New event players' line" });
  const owned = Object.values(state.characters).filter((c) => c.owner !== undefined);
  const to = h("select", { "aria-label": "New event: send to" }, ...options([["", "Everyone"], ...owned.map((c): [string, string] => [c.id, `Only ${c.name}'s player`])]));
  const form = h("form", { class: "write-event" }, h("div", { class: "actions" }, title, kind, place, h("label", { class: "inline" }, "Players' line ", to)), gm, players, h("div", { class: "actions" }, h("button", { type: "submit" }, "Add event")));
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const [at, id] = place.value.split(":");
    submit({
      type: "writeEvent",
      by: GM,
      title: title.value,
      kind: kind.value as EventKind,
      gm: gm.value,
      players: players.value,
      ...(to.value !== "" && { characterId: to.value, private: true }),
      ...((at === "room" || at === "hall") && id !== undefined && { where: { at, id } }),
    });
    form.reset();
  });
  return h("details", { class: "add" }, h("summary", {}, "Write an event by hand"), form);
}

export function eventsPanel(state: GameState, submit: (a: Action) => void): HTMLElement {
  const ev = state.events;
  if (!ev.pack && !ui.packSent) {
    ui.packSent = true;
    submit({ type: "setEventPack", by: GM, pack: PERFECT_EDITION_EVENTS });
  }
  const where = h("select", { "aria-label": "Where" }, ...options(whereOptions(state), ui.where));
  where.addEventListener("change", () => (ui.where = where.value));
  const kinds = EVENT_KINDS.map((k) => {
    const box = h("input", { type: "checkbox", checked: ui.kinds.has(k), "aria-label": EVENT_KIND_LABELS[k] });
    box.addEventListener("change", () => (box.checked ? ui.kinds.add(k) : ui.kinds.delete(k)));
    return h("label", { class: "inline" }, box, ` ${EVENT_KIND_LABELS[k]}`);
  });
  const chance = h("input", { type: "number", min: 0, max: 100, value: ev.deliveryChance, class: "num", "aria-label": "Delivery chance" });
  chance.addEventListener("change", () => submit({ type: "setEventOptions", by: GM, deliveryChance: Number(chance.value) }));

  const sector = state.sector;
  const stocked = sector ? (ev.stocked[sector.current] ?? []) : [];
  const drawn = ev.drawn;
  const unplaced = ev.queued.filter((e) => e.trigger === undefined);
  return h(
    "div",
    {},
    h(
      "div",
      { class: "actions" },
      where,
      h(
        "button",
        {
          type: "button",
          class: "primary",
          onclick: () => submit({ type: "drawEvent", by: GM, where: whereRequest(ui.where), ...(ui.kinds.size < EVENT_KINDS.length && { kinds: [...ui.kinds] }) }),
        },
        "Random event",
      ),
    ),
    h("div", { class: "actions" }, ...kinds),
    h(
      "div",
      { class: "actions" },
      h("label", { class: "inline" }, "Chance a random event delivers a pending objective ", chance, " %"),
      h("span", { class: "meta" }, "New floors are stocked while Pacing is at Lead."),
      sector ? h("button", { type: "button", onclick: () => submit({ type: "stockFloor", by: GM }) }, stocked.length > 0 ? "Re-stock this floor" : "Stock this floor") : "",
    ),
    drawn ? h("ul", { class: "slots" }, eventCard(state, drawn, submit, false)) : h("p", { class: "meta" }, "Nothing drawn. Players see nothing until you run an event."),
    ev.options && ev.options.length > 0
      ? h(
          "ol",
          { class: "options" },
          ...ev.options.map((o, i) =>
            h("li", {}, h("strong", {}, `${o.title}: `), o.gm, " ", h("button", { type: "button", onclick: () => submit({ type: "pickEvent", by: GM, index: i }) }, "Use")),
          ),
        )
      : "",
    sector
      ? h(
          "details",
          { open: ui.open !== "" && stocked.some((e) => e.id === ui.open) },
          h("summary", {}, `Stocked on this floor (${String(stocked.filter((e) => e.ran !== true).length)} waiting; markers on the map)`),
          h("ul", { class: "slots" }, ...stocked.map((e) => eventCard(state, e, submit, true))),
        )
      : "",
    writeForm(state, submit),
    unplaced.length > 0 ? h("div", {}, h("h3", {}, `Your unplaced events (${String(unplaced.length)})`), h("ul", { class: "slots" }, ...unplaced.map((e) => eventCard(state, e, submit, true)))) : "",
    ev.log.length > 0
      ? h("details", {}, h("summary", {}, `Run this mission (${String(ev.log.length)})`), h("ol", {}, ...ev.log.map((e) => h("li", {}, `${e.title} — ${e.where.label}`))))
      : "",
  );
}

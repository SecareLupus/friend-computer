import { BOT_TABLES, FIRST_NAMES, MUTANT_POWERS, NPC_KITS, NPC_LOOKS, NPC_PLANS, NPC_QUIRKS, NPC_QUOTES, NPC_ROLES, SECRET_SOCIETIES } from "@friend-computer/content";
import { CLEARANCE_LETTERS, CLEARANCES, type Action, type Clearance, type GameState, type Npc, type NpcField, type NpcTables } from "@friend-computer/core";
import { h, options } from "./dom.js";

/** The console's NPC panel (pp. 48–53): generate for a room, re-roll or edit fields, add to combat. */

const GM = { kind: "gm" } as const;
const ui = { room: "", kind: "nobody" as Npc["kind"] };

export function npcTables(): NpcTables {
  return {
    roles: NPC_ROLES,
    quirks: NPC_QUIRKS,
    looks: NPC_LOOKS,
    plans: NPC_PLANS,
    quotes: NPC_QUOTES,
    societies: SECRET_SOCIETIES.map((s) => s.name),
    powers: MUTANT_POWERS.map((p) => p.name),
    kits: NPC_KITS,
    names: FIRST_NAMES,
    bots: BOT_TABLES,
  };
}

/** Rooms on the team's current floor, as select options: value is the room type id. */
function roomOptions(state: GameState): [string, string][] {
  const sector = state.sector;
  const floor = sector?.subsectors.find((s) => s.id === sector.current)?.floor;
  const seen = new Set<string>();
  const out: [string, string][] = [["", "Anywhere"]];
  for (const r of floor?.rooms ?? []) {
    if (seen.has(r.typeId)) continue;
    seen.add(r.typeId);
    out.push([r.typeId, r.name]);
  }
  return out;
}

/** Add the NPC to combat, starting one if none is running. Initiative needs only a clearance. */
export function combatAction(state: GameState, npc: Npc): Action {
  const spec = { name: npc.name, clearance: npc.clearance };
  return state.combat ? { type: "addCombatant", by: GM, combatant: spec } : { type: "startCombat", by: GM, combatants: [spec] };
}

const FIELD_LABELS: [NpcField | "name", string][] = [
  ["name", "Name"],
  ["role", "Role"],
  ["look", "Looks"],
  ["quirk", "Quirk"],
  ["plan", "Plan"],
  ["quote", "Quote"],
  ["society", "Secret society"],
  ["power", "Mutant power"],
  ["asimov", "Asimov algorithms"],
];

function npcCard(state: GameState, npc: Npc, submit: (a: Action) => void): HTMLElement {
  const rows = FIELD_LABELS.filter(([f]) => npc[f] !== undefined).map(([field, label]) => {
    const input = h("input", { type: "text", value: String(npc[field] ?? ""), "aria-label": `${npc.name}: ${label}` });
    input.addEventListener("change", () => submit({ type: "editNpc", by: GM, npcId: npc.id, patch: { [field]: input.value } }));
    return h(
      "div",
      { class: "npc-row" },
      h("span", { class: "meta" }, label),
      input,
      field === "name"
        ? ""
        : h("button", { type: "button", title: npc[field] === "" ? "Suggest" : "Re-roll", onclick: () => submit({ type: "rerollNpcField", by: GM, npcId: npc.id, field, tables: npcTables() }) }, npc[field] === "" ? "Suggest" : "↻"),
    );
  });
  return h(
    "li",
    { class: "npc", "data-npc": npc.id },
    h(
      "div",
      { class: "slot-head" },
      h("strong", {}, npc.name),
      h("span", { class: "meta" }, `${npc.kind === "somebody" ? "Somebody" : "Nobody"} · ${npc.role} · ${CLEARANCE_LETTERS[npc.clearance]}${npc.group !== undefined ? ` · ${npc.group}` : ""}`),
      h("button", { type: "button", onclick: () => submit(combatAction(state, npc)) }, state.combat ? "Add to combat" : "Start combat with them"),
      h("button", { type: "button", onclick: () => submit({ type: "deleteNpc", by: GM, npcId: npc.id }) }, "Delete"),
    ),
    ...rows,
    npc.pastLives && npc.pastLives.length > 0
      ? h("div", { class: "npc-row" }, h("span", { class: "meta" }, "Brain's past lives"), h("span", {}, npc.pastLives.join(" → ")), h("button", { type: "button", title: "Re-roll", onclick: () => submit({ type: "rerollNpcField", by: GM, npcId: npc.id, field: "pastLives", tables: npcTables() }) }, "↻"))
      : "",
    npc.gear && npc.gear.length > 0 ? h("div", { class: "meta" }, `${npc.bot ? "Fitted with" : "Gear"}: ${npc.gear.join(", ")}`) : "",
  );
}

/** A blank NPC to fill in by hand (D24); each field then has Suggest. */
function blankNpcForm(submit: (a: Action) => void): HTMLElement {
  const name = h("input", { type: "text", required: true, placeholder: "Name", "aria-label": "Blank NPC name" });
  const role = h("input", { type: "text", placeholder: "Role (optional)", "aria-label": "Blank NPC role" });
  const kind = h("select", { "aria-label": "Blank NPC kind" }, ...options([["somebody", "Somebody"], ["nobody", "Nobody"]], "somebody"));
  const clearance = h("select", { "aria-label": "Blank NPC clearance" }, ...options(CLEARANCES.map((c): [string, string] => [c, c]), "red"));
  const form = h("form", { class: "actions" }, kind, name, role, clearance, h("button", { type: "submit" }, "Add a blank NPC"));
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    submit({ type: "createNpc", by: GM, kind: kind.value as Npc["kind"], name: name.value, ...(role.value.trim() !== "" && { role: role.value }), clearance: clearance.value as Clearance });
    form.reset();
  });
  return form;
}

export function npcPanel(state: GameState, submit: (a: Action) => void): HTMLElement {
  const rooms = roomOptions(state);
  if (!rooms.some(([v]) => v === ui.room)) ui.room = "";
  const room = h("select", { "aria-label": "Room" }, ...options(rooms, ui.room));
  room.addEventListener("change", () => (ui.room = room.value));
  const kind = h("select", { "aria-label": "NPC kind" }, ...options([["nobody", "Nobody (walk-on)"], ["somebody", "Somebody (important)"]], ui.kind));
  kind.addEventListener("change", () => (ui.kind = kind.value as Npc["kind"]));
  const generate = (name?: string, k: Npc["kind"] = ui.kind, bot = false) =>
    submit({ type: "generateNpc", by: GM, kind: k, tables: npcTables(), ...(ui.room !== "" && { roomTypeId: ui.room }), ...(name !== undefined && { name }), ...(bot && { bot }) });
  const memo = state.mission?.memo ?? {};
  const named = [
    ["overdog_name", "the mission's patron"],
    ["underdog_name", "the mission's target"],
  ].flatMap(([key, label]) => {
    const name = memo[key ?? ""];
    if (name === undefined || state.npcs.some((n) => n.name === name)) return [];
    return [h("button", { type: "button", onclick: () => generate(name, "somebody") }, `Make ${label} (${name}) a Somebody`)];
  });
  return h(
    "div",
    {},
    h("div", { class: "actions" }, kind, h("label", { class: "inline" }, "Met in ", room), h("button", { type: "button", class: "primary", onclick: () => generate() }, "Generate an NPC"), h("button", { type: "button", onclick: () => generate(undefined, ui.kind, true) }, "Random bot")),
    named.length > 0 ? h("div", { class: "actions" }, ...named) : "",
    blankNpcForm(submit),
    h("p", { class: "meta" }, "NPCs have no stats (p48); in combat only their clearance counts. Only you see this list."),
    h("ul", { class: "slots" }, ...[...state.npcs].reverse().map((n) => npcCard(state, n, submit))),
  );
}

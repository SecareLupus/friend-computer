import { FIRST_NAMES, importSmgPack, PERFECT_EDITION_MISSIONS, ROOM_TYPES, SECRET_SOCIETIES, SERVICE_GROUPS } from "@friend-computer/content";
import type { Action, GameState, MissionSlot } from "@friend-computer/core";
import { h, options } from "./dom.js";

/** The console's Mission briefing panel (D10): generate, edit slot by slot, issue. */

const GM = { kind: "gm" } as const;
const ui = { excludeAi: true };

const idByName = <T extends { id: string; name: string }>(rows: readonly T[], name: string | undefined) => rows.find((r) => r.name === name)?.id;

/** The generate action. Society and service group go as content ids; the engine knows the rest. */
export function generateAction(state: GameState, excludeAi: boolean): Action {
  const keys = Object.fromEntries(
    Object.values(state.characters).map((c) => {
      const society = idByName(SECRET_SOCIETIES, c.secret.society);
      const group = idByName(SERVICE_GROUPS, c.serviceGroup);
      return [c.id, { ...(society !== undefined && { society }), ...(group !== undefined && { group }) }];
    }),
  );
  return { type: "generateMission", by: GM, excludeAi, keys, names: FIRST_NAMES, roomNames: Object.fromEntries(ROOM_TYPES.map((r) => [r.id, r.name])) };
}

function slotCard(slot: MissionSlot, submit: (a: Action) => void, issued: boolean, suggest: (a: Action) => void): HTMLElement {
  const text = h("textarea", { rows: Math.min(6, Math.max(2, Math.ceil(slot.value.length / 90))), "aria-label": slot.title, placeholder: "Write it yourself, or Suggest" }, slot.value);
  const title = h("input", { type: "text", value: slot.title, class: "slot-title", "aria-label": `${slot.title}: title` });
  title.addEventListener("change", () => submit({ type: "editMissionSlot", by: GM, slotId: slot.id, title: title.value }));
  text.addEventListener("change", () => submit({ type: "editMissionSlot", by: GM, slotId: slot.id, value: text.value }));
  const audience = h(
    "select",
    { "aria-label": `${slot.title}: who sees it` },
    ...options(
      [
        ["players", "Players"],
        ["gm", "GM only"],
      ],
      slot.audience,
    ),
  );
  audience.addEventListener("change", () => submit({ type: "editMissionSlot", by: GM, slotId: slot.id, audience: audience.value as "players" | "gm" }));
  return h(
    "li",
    { class: `slot${slot.locked ? " locked" : ""}`, "data-slot": slot.id },
    h(
      "div",
      { class: "slot-head" },
      // Hand-written slots can be renamed; generated ones keep their pack title.
      slot.kind !== "hook" && slot.expr === "" && slot.id !== "x0" ? title : h("strong", {}, slot.title),
      slot.ai ? h("span", { class: "badge", title: "Includes AI-written content" }, "AI") : "",
      slot.kind === "objective"
        ? h("span", { class: `meta ${slot.visibility ?? ""}` }, `${slot.visibility === "secret" ? "secret" : "public"}, ${slot.delivery === "later" ? "found in play" : "at the briefing"}`)
        : slot.kind === "hook"
          ? h("span", { class: "meta secret" }, "bait note, sent privately at the briefing")
          : audience,
      slot.kind === "objective" && issued
        ? slot.delivered === true
          ? h("span", { class: "meta" }, "✓ delivered")
          : h(
              "span",
              { class: "inline" },
              h("button", { type: "button", class: "primary", onclick: () => submit({ type: "deliverObjective", by: GM, slotId: slot.id }) }, "Deliver now"),
              slot.delivery === "later"
                ? h("button", { type: "button", onclick: () => submit({ type: "drawEvent", by: GM, where: { at: "floor" }, objectiveSlotId: slot.id }) }, "Deliver via an event")
                : "",
            )
        : "",
      h("button", { type: "button", onclick: () => submit({ type: "editMissionSlot", by: GM, slotId: slot.id, locked: !slot.locked }) }, slot.locked ? "🔒 Locked" : "Lock"),
      h("button", { type: "button", disabled: slot.locked, onclick: () => suggest({ type: "rerollMissionSlot", by: GM, slotId: slot.id }) }, slot.expr === "" ? "Suggest" : "Re-roll"),
      h("button", { type: "button", disabled: slot.locked, onclick: () => suggest({ type: "offerMissionOptions", by: GM, slotId: slot.id }) }, "Pick from 3"),
      h("button", { type: "button", title: "Earlier", onclick: () => submit({ type: "moveMissionSlot", by: GM, slotId: slot.id, delta: -1 }) }, "↑"),
      h("button", { type: "button", title: "Later", onclick: () => submit({ type: "moveMissionSlot", by: GM, slotId: slot.id, delta: 1 }) }, "↓"),
      h("button", { type: "button", onclick: () => submit({ type: "removeMissionSlot", by: GM, slotId: slot.id }) }, "Remove"),
    ),
    text,
    slot.options
      ? h(
          "ol",
          { class: "options" },
          ...slot.options.map((o, i) => h("li", {}, h("button", { type: "button", onclick: () => submit({ type: "pickMissionOption", by: GM, slotId: slot.id, index: i }) }, "Use"), ` ${o}`)),
        )
      : "",
  );
}

/** Add a section or an objective by hand (D24). */
function addSlotForm(state: GameState, submit: (a: Action) => Promise<boolean>): HTMLElement {
  const issued = state.mission?.issued === true;
  const kind = h("select", { name: "kind", "aria-label": "New slot kind" }, ...options([["objective", "Objective"], ["section", "Briefing section"]], "objective"));
  const title = h("input", { name: "title", type: "text", placeholder: "Title", required: true, "aria-label": "New slot title" });
  const value = h("textarea", { name: "value", rows: 2, placeholder: "Text (or leave blank and Suggest)", "aria-label": "New slot text" });
  const who = h("select", { name: "who", "aria-label": "New objective: for whom" }, ...options([["", "The team"], ...Object.values(state.characters).map((c): [string, string] => [c.id, c.name])]));
  const visibility = h("select", { name: "visibility", "aria-label": "New objective: public or secret" }, ...options([["public", "Public"], ["secret", "Secret"]]));
  const delivery = h("select", { name: "delivery", "aria-label": "New objective: when" }, ...options(issued ? [["later", "Found in play"]] : [["briefing", "At the briefing"], ["later", "Found in play"]]));
  const bait = h("input", { name: "bait", type: "text", placeholder: "Bait note leading to it (optional; one Troubleshooter, found in play)", "aria-label": "New objective: bait note" });
  const audience = h("select", { name: "audience", "aria-label": "New section: who sees it" }, ...options([["players", "Players"], ["gm", "GM only"]]));
  const objectiveOnly = h("span", { class: "inline" }, who, visibility, delivery);
  const sync = () => {
    const obj = kind.value === "objective";
    objectiveOnly.hidden = !obj;
    bait.hidden = !obj;
    audience.hidden = obj;
  };
  kind.addEventListener("change", sync);
  sync();
  const form = h(
    "form",
    { class: "add-slot" },
    h("div", { class: "actions" }, kind, title, objectiveOnly, audience),
    value,
    bait,
    h("div", { class: "actions" }, h("button", { type: "submit" }, "Add")),
  );
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const obj = kind.value === "objective";
    void submit({
      type: "addMissionSlot",
      by: GM,
      kind: obj ? "objective" : "section",
      title: title.value,
      value: value.value,
      ...(obj
        ? {
            visibility: visibility.value as "public" | "secret",
            delivery: delivery.value as "briefing" | "later",
            ...(who.value !== "" && { characterId: who.value }),
            ...(bait.value.trim() !== "" && { bait: bait.value }),
          }
        : { audience: audience.value as "players" | "gm" }),
    }).then((ok) => ok && form.reset());
  });
  return h("details", { class: "add" }, h("summary", {}, "Add a section or objective by hand"), form);
}

export function missionPanel(state: GameState, submit: (a: Action) => Promise<boolean>, onError: (m: string) => void): HTMLElement {
  const loaded = state.missionPack;
  const mission = state.mission;
  const packPick = h(
    "select",
    { "aria-label": "Mission pack" },
    ...options(
      [
        [PERFECT_EDITION_MISSIONS.id, PERFECT_EDITION_MISSIONS.name],
        ...(loaded && loaded.id !== PERFECT_EDITION_MISSIONS.id ? [[loaded.id, loaded.name] as const] : []),
      ],
      loaded?.id ?? PERFECT_EDITION_MISSIONS.id,
    ),
  );
  packPick.addEventListener("change", () => {
    if (packPick.value === PERFECT_EDITION_MISSIONS.id) submit({ type: "setMissionPack", by: GM, pack: PERFECT_EDITION_MISSIONS });
  });
  const file = h("input", { type: "file", accept: ".js,.json,application/json,text/javascript", "aria-label": "Import Super Mission Generator data" });
  file.addEventListener("change", () => {
    const f = file.files?.[0];
    if (!f) return;
    void f.text().then((text) => {
      const pack = importSmgPack(text);
      if (typeof pack === "string") return onError(`Import: ${pack}`);
      submit({ type: "setMissionPack", by: GM, pack });
      file.value = "";
    });
  });
  const exclude = h("input", { type: "checkbox", checked: ui.excludeAi });
  exclude.addEventListener("change", () => (ui.excludeAi = exclude.checked));
  const generate = async () => {
    if (mission && !confirm("Replace the current mission?")) return;
    const pack = loaded ?? PERFECT_EDITION_MISSIONS;
    // Load the pack first; the generate action needs it in the game.
    if (!loaded && !(await submit({ type: "setMissionPack", by: GM, pack }))) return;
    await submit(generateAction(state, ui.excludeAi));
  };
  const pack = loaded ?? PERFECT_EDITION_MISSIONS;
  const head = h(
    "div",
    { class: "actions" },
    packPick,
    h("label", { class: "inline" }, "Import SMG data ", file),
    h("label", { class: "inline" }, exclude, " Leave out AI-written entries"),
    h("button", { type: "button", class: mission ? "" : "primary", onclick: () => void generate() }, mission ? "New mission" : "Generate a mission"),
  );
  const notes = [
    pack.draft === "ai" ? h("p", { class: "meta" }, "This pack is an AI draft written for friend-computer; rewrite before publishing anything from it.") : "",
    pack.source !== undefined ? h("p", { class: "meta" }, pack.source) : "",
  ];
  const blankTitle = h("input", { type: "text", placeholder: "Mission name", "aria-label": "Blank mission name" });
  const blank = h(
    "div",
    { class: "actions" },
    blankTitle,
    h(
      "button",
      {
        type: "button",
        onclick: () => {
          if (mission && !confirm("Replace the current mission with a blank one?")) return;
          void submit({ type: "newMission", by: GM, title: blankTitle.value, names: FIRST_NAMES });
        },
      },
      "Start a blank mission",
    ),
  );
  if (!mission) return h("div", {}, head, blank, ...notes);
  // Suggest on a hand-written slot borrows from the pack: load it first if needed.
  const suggest = (a: Action) => void (async () => {
    if (!state.missionPack && !(await submit({ type: "setMissionPack", by: GM, pack: PERFECT_EDITION_MISSIONS }))) return;
    await submit(a);
  })();
  const card = (s: MissionSlot) => slotCard(s, (a) => void submit(a), mission.issued, suggest);
  const sections = mission.slots.filter((s) => s.kind === "section");
  const team = mission.slots.filter((s) => s.kind === "objective" && s.characterId === undefined);
  const byCharacter = Object.values(state.characters).map((c) => [c, mission.slots.filter((s) => s.characterId === c.id)] as const).filter(([, s]) => s.length > 0);
  const nameOf = (typeId: string) => ROOM_TYPES.find((r) => r.id === typeId)?.name ?? typeId;
  return h(
    "div",
    {},
    head,
    ...notes,
    h("p", {}, h("strong", {}, mission.packName), mission.issued ? " — issued to players" : " — not issued yet"),
    mission.addedRooms.length > 0
      ? h("p", { class: "meta" }, `Added to the sector for this mission: ${mission.addedRooms.map((r) => `${nameOf(r.typeId)} (${r.subsectorId})`).join(", ")}`)
      : "",
    h("ul", { class: "slots" }, ...sections.map(card)),
    team.length > 0 ? h("h3", {}, "Team objectives") : "",
    h("ul", { class: "slots" }, ...team.map(card)),
    ...byCharacter.flatMap(([c, slots]) => [h("h3", {}, `${c.name}'s objectives`), h("ul", { class: "slots" }, ...slots.map(card))]),
    addSlotForm(state, submit),
    h(
      "div",
      { class: "actions" },
      h("button", { type: "button", onclick: () => submit({ type: "rerollMission", by: GM }) }, "Re-roll everything not locked"),
      mission.issued
        ? h("span", { class: "meta" }, "Issued. Deliver the remaining objectives as players take the bait; edit sheets for anything else.")
        : h(
            "button",
            {
              type: "button",
              class: "primary",
              onclick: () => {
                if (confirm("Issue: the briefing and briefing-time objectives to everyone, bait notes privately to their owners?")) void submit({ type: "issueMission", by: GM });
              },
            },
            "Issue to players",
          ),
      h("button", { type: "button", onclick: () => confirm("Discard this mission?") && submit({ type: "clearMission", by: GM }) }, "Discard"),
    ),
  );
}

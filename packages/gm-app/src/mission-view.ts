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

function slotCard(slot: MissionSlot, submit: (a: Action) => void, issued: boolean): HTMLElement {
  const text = h("textarea", { rows: Math.min(6, Math.max(2, Math.ceil(slot.value.length / 90))), "aria-label": slot.title }, slot.value);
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
      h("strong", {}, slot.title),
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
      h("button", { type: "button", disabled: slot.locked, onclick: () => submit({ type: "rerollMissionSlot", by: GM, slotId: slot.id }) }, "Re-roll"),
      h("button", { type: "button", disabled: slot.locked, onclick: () => submit({ type: "offerMissionOptions", by: GM, slotId: slot.id }) }, "Pick from 3"),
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
  if (!mission) return h("div", {}, head, ...notes);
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
    h("ul", { class: "slots" }, ...sections.map((s) => slotCard(s, submit, mission.issued))),
    team.length > 0 ? h("h3", {}, "Team objectives") : "",
    h("ul", { class: "slots" }, ...team.map((s) => slotCard(s, submit, mission.issued))),
    ...byCharacter.flatMap(([c, slots]) => [h("h3", {}, `${c.name}'s objectives`), h("ul", { class: "slots" }, ...slots.map((s) => slotCard(s, submit, mission.issued)))]),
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

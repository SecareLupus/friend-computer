import { catalogueItem, MUTANT_POWERS, SECRET_SOCIETIES, SERVICE_GROUPS } from "@friend-computer/content";
import {
  currentPicker,
  draftDone,
  missingFor,
  SKILL_LABELS,
  SKILLS,
  type Action,
  type BridgeUser,
  type CreationState,
  type CreationTables,
  type GearItem,
} from "@friend-computer/core";
import { catalogueLine } from "./catalogue.js";
import { parseGearLines } from "./character-form.js";
import { h, options } from "./dom.js";

/** GM console side of guided creation (pp. 20–23). Players fill in their seats from Foundry. */

const GM = { kind: "gm" } as const;

/** The tables from the content package, plus the p21 starting gear. */
export function creationTables(): CreationTables {
  const lines = ["redLaserPistol", "redReflecArmour"].flatMap((id) => {
    const item = catalogueItem(id);
    return item ? [catalogueLine(item)] : [];
  });
  const gear = parseGearLines(lines.join("\n"), "g");
  return {
    serviceGroups: SERVICE_GROUPS.map((g) => ({ id: g.id, name: g.name, stat: g.stat, minusSkills: g.minusSkills })),
    societies: SECRET_SOCIETIES.map((s) => ({ id: s.id, name: s.name, plusSkill: s.plusSkill, minusSkill: s.minusSkill })),
    powers: MUTANT_POWERS.map((p) => ({ id: p.id, name: p.name })),
    startingGear: typeof gear === "string" ? ([] as GearItem[]) : gear,
  };
}

/** Three random capital letters (p20: decanting sector). */
export function randomSector(random: () => number = Math.random): string {
  return Array.from({ length: 3 }, () => String.fromCharCode(65 + Math.floor(random() * 26))).join("");
}

export function creationPanel(
  creation: CreationState | undefined,
  users: readonly BridgeUser[],
  submit: (a: Action) => void,
  onError: (m: string) => void,
): HTMLElement {
  const nameOf = (id: string) => users.find((u) => u.id === id)?.name ?? id;
  if (!creation) {
    const players = users.filter((u) => !u.isGM);
    const boxes = players.map((u) => h("label", { class: "inline" }, h("input", { type: "checkbox", value: u.id, checked: u.active }), u.name));
    const mode = h("select", {}, ...options([["draft", "Skill draft (competitive)"], ["free", "Non-competitive"]]));
    return h(
      "div",
      {},
      h("p", { class: "meta" }, "Seats go clockwise in the order ticked. Players fill in their Troubleshooters from their Foundry panel."),
      players.length > 0 ? h("div", { class: "gear" }, ...boxes) : h("p", {}, "No players connected in Foundry."),
      mode,
      h(
        "button",
        {
          type: "button",
          onclick: () => {
            const seats = boxes.flatMap((b) => {
              const input = b.querySelector("input");
              return input?.checked ? [{ playerId: input.value, sector: randomSector() }] : [];
            });
            if (seats.length === 0) return onError("Tick at least one player.");
            submit({ type: "startCreation", by: GM, seats, mode: mode.value as "draft" | "free", tables: creationTables() });
          },
        },
        "Start creation",
      ),
    );
  }

  const picker = currentPicker(creation);
  const t = creation.tables;
  const status =
    creation.mode === "free"
      ? "Non-competitive: each player rates their own Skills."
      : draftDone(creation)
        ? "Skill draft complete."
        : `Skill draft, round ${String(creation.round)} (+${String(creation.round)}/−${String(creation.round)}): ${nameOf(creation.seats[picker ?? 0]?.playerId ?? "")} picks.`;

  const rows = creation.seats.map((seat, i) => {
    const pickSel = (key: "serviceGroupId" | "societyId" | "powerId", list: readonly { id: string; name: string }[], label: string) => {
      const sel = h("select", { "aria-label": label }, ...options([["", `— ${label} —`], ...list.map((x): [string, string] => [x.id, x.name])], seat[key] ?? ""));
      sel.addEventListener("change", () => {
        if (sel.value !== "") submit({ type: "setCreationDetails", by: GM, playerId: seat.playerId, [key]: sel.value });
      });
      return sel;
    };
    const text = (key: "name" | "violenceButton" | "treasonButton", label: string) => {
      const input = h("input", { value: seat[key] ?? "", placeholder: label, "aria-label": label, maxlength: key === "name" ? 40 : 500 });
      input.addEventListener("change", () => submit({ type: "setCreationDetails", by: GM, playerId: seat.playerId, [key]: input.value }));
      return input;
    };
    const missing = missingFor(creation, seat);
    const skills = SKILLS.filter((s) => seat.skills[s] !== undefined)
      .map((s) => `${SKILL_LABELS[s]} ${(seat.skills[s] ?? 0) > 0 ? "+" : ""}${String(seat.skills[s])}`)
      .join(", ");
    return h(
      "li",
      { class: i === picker ? "picking" : "" },
      h("strong", {}, `${nameOf(seat.playerId)} — ${seat.name ? `${seat.name}-R-${seat.sector}-1` : `(unnamed)-R-${seat.sector}-1`}`),
      h("div", { class: "actions" }, text("name", "Clone name"), pickSel("serviceGroupId", t.serviceGroups, "service group"), pickSel("societyId", t.societies, "secret society"), pickSel("powerId", t.powers, "mutant power")),
      h("div", { class: "actions" }, text("violenceButton", "Violence button"), text("treasonButton", "Treason button")),
      h("div", { class: "meta" }, `Skills: ${skills}`),
      h("div", { class: "meta" }, missing.length > 0 ? `Still needs: ${missing.join(", ")}` : "Ready."),
    );
  });

  const draftFor = h("select", { "aria-label": "Skill to pick for them" });
  const pickerSeat = picker !== undefined ? creation.seats[picker] : undefined;
  if (pickerSeat) draftFor.append(...options(SKILLS.filter((s) => pickerSeat.skills[s] === undefined).map((s): [string, string] => [s, SKILL_LABELS[s]])));
  const ready = creation.seats.every((s) => missingFor(creation, s).length === 0);
  return h(
    "div",
    {},
    h("p", {}, status),
    h("ol", { class: "seats" }, ...rows),
    h(
      "div",
      { class: "actions" },
      pickerSeat
        ? h("span", {}, `Pick for ${nameOf(pickerSeat.playerId)}: `, draftFor, h("button", { type: "button", onclick: () => submit({ type: "draftSkill", by: GM, skill: draftFor.value as (typeof SKILLS)[number] }) }, `Take +${String(creation.round)}`))
        : "",
      h("button", { type: "button", class: "primary", disabled: !ready, onclick: () => submit({ type: "finishCreation", by: GM }) }, "Finish: create the Troubleshooters"),
      h("button", { type: "button", class: "danger", onclick: () => submit({ type: "cancelCreation", by: GM }) }, "Cancel creation"),
    ),
  );
}

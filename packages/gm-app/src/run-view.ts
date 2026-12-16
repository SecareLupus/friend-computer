import { BUTTON_IDEAS, FIRST_NAMES } from "@friend-computer/content";
import {
  MBDS,
  RUN_PHASE_LABELS,
  RUN_PHASES,
  validateCharacterData,
  type Action,
  type BridgeUser,
  type CharacterData,
  type GameState,
  type Mbd,
  type RandomTables,
} from "@friend-computer/core";
import { MBD_LABELS } from "./character-form.js";
import { creationTables } from "./creation-view.js";
import { h, options } from "./dom.js";

/** The console's Mission panel (D22): phases, quick Troubleshooters, duties, next mission, rosters. */

const GM = { kind: "gm" } as const;

export function randomTables(): RandomTables {
  return {
    ...creationTables(),
    names: FIRST_NAMES,
    violenceButtons: BUTTON_IDEAS.filter((b) => b.kind === "violence").map((b) => b.text),
    treasonButtons: BUTTON_IDEAS.filter((b) => b.kind === "treason").map((b) => b.text),
  };
}

/** A shuffle of the six duties over the team; duties repeat only past six people. */
export function randomDuties(characterIds: readonly string[], random: () => number = Math.random): Record<string, Mbd> {
  const out: Record<string, Mbd> = {};
  let pool: Mbd[] = [];
  for (const id of characterIds) {
    if (pool.length === 0) pool = [...MBDS];
    const i = Math.floor(random() * pool.length);
    out[id] = pool.splice(i, 1)[0] ?? "teamLeader";
  }
  return out;
}

/** Roster file: the characters' data, without ids or per-game owners' ids kept unless they're here. */
export interface RosterFile {
  readonly kind: "friend-computer-roster";
  readonly version: 1;
  readonly characters: readonly CharacterData[];
}

export function rosterOf(state: GameState): RosterFile {
  return { kind: "friend-computer-roster", version: 1, characters: Object.values(state.characters).map(({ id: _id, ...data }) => (void _id, data)) };
}

/** Parse a roster file into createCharacter data. Owners not connected in this game become GM-controlled. */
export function parseRoster(text: string, knownPlayers: readonly string[]): CharacterData[] | string {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return "not a JSON file";
  }
  const r = raw as Partial<RosterFile>;
  if (r.kind !== "friend-computer-roster" || r.version !== 1 || !Array.isArray(r.characters)) return "not a Friend Computer roster";
  const out: CharacterData[] = [];
  for (const [i, c] of r.characters.entries()) {
    const data = validateCharacterData(c);
    if (typeof data === "string") return `character ${String(i + 1)}: ${data}`;
    if (data.owner !== undefined && !knownPlayers.includes(data.owner)) {
      const { owner: _o, ...unowned } = data;
      void _o;
      out.push(unowned);
    } else out.push(data);
  }
  return out;
}

export function runPanel(state: GameState, users: readonly BridgeUser[], submit: (a: Action) => void, onError: (m: string) => void): HTMLElement {
  const run = state.run;
  const characters = Object.values(state.characters);
  const players = users.filter((u) => !u.isGM);
  const phases = h(
    "div",
    { class: "phases" },
    ...RUN_PHASES.map((p) =>
      h("button", { type: "button", class: p === run.phase ? "primary" : "", onclick: () => submit({ type: "setRunPhase", by: GM, phase: p }) }, RUN_PHASE_LABELS[p]),
    ),
  );

  const clones = h("input", { type: "number", min: 1, max: 20, value: run.clonesPerMission, class: "num", "aria-label": "Clones per mission" });
  clones.addEventListener("change", () => submit({ type: "setClonesPerMission", by: GM, clones: Number(clones.value) }));

  const meta = (key: "carryXp" | "upgrades", label: string, checked: boolean) => {
    const box = h("input", { type: "checkbox", checked, "aria-label": label });
    box.addEventListener("change", () => submit({ type: "setMetaOptions", by: GM, [key]: box.checked }));
    return h("label", { class: "inline", title: "Meta-layer (D22): off by default" }, box, ` ${label}`);
  };
  const style = h("select", { "aria-label": "Skill style" }, ...options([["draft", "Simulated Skill draft"], ["spread", "Non-competitive spread"]]));
  const withoutCharacter = players.filter((u) => u.active && !characters.some((c) => c.owner === u.id));
  const quick = h(
    "div",
    { class: "actions" },
    h(
      "button",
      {
        type: "button",
        class: "primary",
        disabled: withoutCharacter.length === 0,
        onclick: () => submit({ type: "createRandomCharacters", by: GM, owners: withoutCharacter.map((u) => u.id), style: style.value as "draft" | "spread", tables: randomTables() }),
      },
      `Random Troubleshooters for ${withoutCharacter.length > 0 ? withoutCharacter.map((u) => u.name).join(", ") : "nobody (everyone connected has one)"}`,
    ),
    style,
    h("button", { type: "button", onclick: () => submit({ type: "createRandomCharacters", by: GM, owners: [null], style: "spread", tables: randomTables() }) }, "Random GM-controlled Troubleshooter"),
  );

  const duties = h(
    "div",
    { class: "actions" },
    h(
      "button",
      {
        type: "button",
        disabled: characters.length === 0,
        onclick: () => submit({ type: "assignMbds", by: GM, assignments: randomDuties(characters.filter((c) => !c.wounds.dead).map((c) => c.id)) }),
      },
      "Hand out duties at random",
    ),
    h("span", { class: "meta" }, characters.filter((c) => c.mbd).map((c) => `${c.name}: ${MBD_LABELS[c.mbd as Mbd]}`).join(" · ") || "No duties assigned."),
  );

  const file = h("input", { type: "file", accept: "application/json,.json", "aria-label": "Load roster" });
  file.addEventListener("change", () => {
    const f = file.files?.[0];
    if (!f) return;
    void f.text().then((text) => {
      const parsed = parseRoster(text, players.map((u) => u.id));
      if (typeof parsed === "string") return onError(`Roster: ${parsed}`);
      for (const data of parsed) submit({ type: "createCharacter", by: GM, data });
      file.value = "";
    });
  });
  const save = h(
    "button",
    {
      type: "button",
      disabled: characters.length === 0,
      onclick: () => {
        const blob = new Blob([JSON.stringify(rosterOf(state), null, 2)], { type: "application/json" });
        const a = h("a", { href: URL.createObjectURL(blob), download: "roster.json" });
        a.click();
        URL.revokeObjectURL(a.href);
      },
    },
    "Save roster",
  );

  return h(
    "div",
    {},
    h("p", {}, h("strong", {}, `Mission ${String(run.number)}`), ` — ${RUN_PHASE_LABELS[run.phase]}`),
    phases,
    h("h3", {}, "Troubleshooters"),
    quick,
    h("div", { class: "actions" }, save, h("label", { class: "inline" }, "Load roster ", file)),
    h("h3", {}, "Mandatory Bonus Duties"),
    duties,
    h("h3", {}, "Campaign"),
    h(
      "div",
      { class: "actions" },
      h("label", { class: "inline" }, "Clones per mission ", clones),
      meta("carryXp", "XP carries over", run.carryXp),
      meta("upgrades", "Upgrade Points are spent and kept", run.upgrades),
      h(
        "button",
        {
          type: "button",
          onclick: () => {
            if (confirm(`Start mission ${String(run.number + 1)}? Everyone gets ${String(run.clonesPerMission)} fresh clones; wounds, flags, duties and objectives are cleared${run.carryXp ? "" : ", XP is reset"}${run.upgrades ? "" : ", Upgrade Points are dropped"}.`)) {
              submit({ type: "startNextRun", by: GM });
            }
          },
        },
        "Start the next mission",
      ),
    ),
  );
}

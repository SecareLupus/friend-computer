import { EMPTY_DEBRIEF, fullName, leaders, SKILL_LABELS, SKILLS, STAT_LABELS, STATS, tally, UP_COST, type Action, type Character, type FailPenalty, type GameState, type ObjectiveScore } from "@friend-computer/core";
import { h, options } from "./dom.js";

/** The console's Debriefing panel (pp. 13, 26; D20 for the vote). */

const GM = { kind: "gm" } as const;
/** Winners the GM has ticked; undefined = default to the vote leaders. */
const ui: { winners?: Set<string> } = {};

function upgradeForm(c: Character, submit: (a: Action) => void): HTMLElement {
  const what = h(
    "select",
    { "aria-label": `${c.name}: upgrade` },
    ...options([
      ["clone", `Extra clone (${String(UP_COST.clone)} UP)`],
      ...STATS.map((s): [string, string] => [`stat:${s}`, `${STAT_LABELS[s]} +1 (${String(UP_COST.stat)} UP)`]),
      ...SKILLS.map((s): [string, string] => [`skill:${s}`, `${SKILL_LABELS[s]} +1 (${String(UP_COST.skill)} UP)`]),
    ]),
  );
  const buy = () => {
    const [kind, which] = what.value.split(":");
    submit({
      type: "spendUpgrade",
      by: GM,
      characterId: c.id,
      buy: kind === "stat" ? { kind: "stat", stat: which as (typeof STATS)[number] } : kind === "skill" ? { kind: "skill", skill: which as (typeof SKILLS)[number] } : { kind: "clone" },
    });
  };
  return h("span", { class: "inline" }, what, h("button", { type: "button", onclick: buy }, "Spend"));
}

export function debriefPanel(state: GameState, submit: (a: Action) => void): HTMLElement {
  const d = state.debrief ?? EMPTY_DEBRIEF;
  const characters = Object.values(state.characters);
  const inPhase = state.run.phase === "debriefing";
  const history = state.history.length
    ? h(
        "details",
        {},
        h("summary", {}, `Past missions (${String(state.history.length)})`),
        h(
          "ul",
          {},
          ...[...state.history].reverse().map((s) =>
            h("li", {}, `Mission ${String(s.run)}: ${s.title} — ${s.missionMet ? "met" : "failed"}; `, s.entries.map((e) => `${e.name} ${String(e.up)} UP${e.weekcycle ? " ★" : ""}`).join(", ")),
          ),
        ),
      )
    : "";
  if (!inPhase) return h("div", {}, h("p", { class: "meta" }, "Move the mission to Debriefing to score it, take votes and hand out rewards."), history);

  if (d.finished) {
    const last = state.history[state.history.length - 1];
    return h(
      "div",
      {},
      h("p", {}, h("strong", {}, "Debriefing finished."), state.run.upgrades ? " Players can spend Upgrade Points now." : " Upgrades are off: Upgrade Points are the score."),
      h(
        "table",
        { class: "summary" },
        h("tr", {}, h("th", {}, "Troubleshooter"), h("th", {}, "XP"), h("th", {}, "UP earned"), h("th", {}, "UP now"), h("th", {}, "")),
        ...(last?.entries ?? []).map((e) => {
          const c = state.characters[e.characterId];
          return h(
            "tr",
            {},
            h("td", {}, `${e.name}${e.weekcycle ? " ★" : ""}${e.deadDead ? " (dead-dead)" : ""}`),
            h("td", {}, `${e.xp >= 0 ? "+" : ""}${String(e.xp)}`),
            h("td", {}, String(e.up)),
            h("td", {}, String(c?.upgradePoints ?? 0)),
            h("td", {}, c && state.run.upgrades && (c.upgradePoints ?? 0) > 0 ? upgradeForm(c, submit) : ""),
          );
        }),
      ),
      history,
    );
  }

  const mission = h("select", { "aria-label": "Mission objective" }, ...options([["", "— rule on it —"], ["met", "Met"], ["failed", "Not met"]], d.missionMet === undefined ? "" : d.missionMet ? "met" : "failed"));
  mission.addEventListener("change", () => mission.value !== "" && submit({ type: "scoreDebrief", by: GM, missionMet: mission.value === "met" }));

  const objectives = characters.flatMap((c) =>
    (c.secret.objectives ?? []).map((text, i) => {
      const key = `${c.id}:${String(i)}`;
      const v = d.scores[key];
      const score = h("select", { "aria-label": `${c.name}: ${text}` }, ...options([["unscored", "Not scored"], ["met", "Met"], ["failed", "Failed"]], v?.score ?? "unscored"));
      const penalty = h(
        "select",
        { "aria-label": `${c.name}: penalty`, hidden: v?.score !== "failed" },
        ...options([["xpMoxie", "−100 XP, −2 Moxie"], ["clone", "Shot (−1 clone)"], ["both", "Both"]], v?.penalty ?? "xpMoxie"),
      );
      const send = () => submit({ type: "scoreDebrief", by: GM, scores: { [key]: { score: score.value as ObjectiveScore, ...(score.value === "failed" && { penalty: penalty.value as FailPenalty }) } } });
      score.addEventListener("change", send);
      penalty.addEventListener("change", send);
      return h("li", {}, h("strong", {}, `${c.name}: `), text, " ", score, penalty);
    }),
  );

  const votes = tally(d);
  const top = new Set(leaders(d));
  const winners = ui.winners ?? top;
  const weekcycle = characters.map((c) => {
    const box = h("input", { type: "checkbox", checked: winners.has(c.id) });
    box.addEventListener("change", () => {
      const next = new Set(winners);
      if (box.checked) next.add(c.id);
      else next.delete(c.id);
      ui.winners = next;
    });
    const n = votes.find(([id]) => id === c.id)?.[1] ?? 0;
    return h("li", {}, h("label", { class: "inline" }, box, ` ${fullName(c)} — ${String(n)} vote${n === 1 ? "" : "s"}${top.has(c.id) ? " (leading)" : ""}`));
  });
  const voters = new Set(characters.flatMap((c) => (c.owner !== undefined ? [c.owner] : [])));

  return h(
    "div",
    {},
    h("div", { class: "actions" }, h("label", { class: "inline" }, "Mission objective ", mission)),
    h("h3", {}, "Secret objectives received"),
    objectives.length > 0 ? h("ul", { class: "objectives" }, ...objectives) : h("p", { class: "meta" }, "No secret objectives were delivered."),
    h("h3", {}, `Troubleshooter of the Weekcycle (${String(Object.keys(d.votes).length)} of ${String(voters.size)} players voted)`),
    h("p", { class: "meta" }, "Players vote in their panel for anyone but themselves. You break ties, and may award everyone tied (D20)."),
    h("ul", { class: "weekcycle" }, ...weekcycle),
    h(
      "div",
      { class: "actions" },
      h(
        "button",
        {
          type: "button",
          class: "primary",
          disabled: d.missionMet === undefined,
          onclick: () => {
            if (confirm("Finish the debriefing? Rewards and penalties are applied now.")) {
              submit({ type: "finishDebrief", by: GM, winners: [...winners] });
              delete ui.winners;
            }
          },
        },
        "Finish debriefing",
      ),
    ),
    history,
  );
}

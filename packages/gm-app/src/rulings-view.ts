import { CONSEQUENCES, type Consequence } from "@friend-computer/content";
import {
  assistLevels,
  LIKELIHOOD_LABELS,
  LIKELIHOODS,
  TRIGGERS,
  type Action,
  type Area,
  type CharacterId,
  type EventCard,
  type GameEvent,
  type GameState,
  type Likelihood,
} from "@friend-computer/core";
import { h, options } from "./dom.js";
import { eventCard } from "./events-view.js";

/** Rulings help (M3, D24): the Difficulty ladder, the consequence table, the oracle, queued trigger events. */

const GM = { kind: "gm" } as const;

// --- Difficulty -----------------------------------------------------------------------------------------

/** The book's ladder (p27). */
export const DIFFICULTY_LADDER: readonly [number, string][] = [
  [1, "Easy"],
  [2, "Average"],
  [3, "Hard"],
  [4, "Very Hard"],
  [5, "No Seriously This Is Super Hard"],
];

/**
 * A Difficulty giving about even odds for this NODE: each die succeeds on a 5 or 6, so about
 * a third of the dice (NODE plus the Computer die) come up. Ours; the GM can change it.
 */
export function evenOdds(node: number): number {
  const dice = Math.max(0, node) + 1;
  return Math.min(5, Math.max(1, Math.round(dice / 3)));
}

// --- consequences ---------------------------------------------------------------------------------------

export interface Failure {
  readonly rollId: number;
  readonly characterId: CharacterId;
  readonly action: string;
  readonly missing: number;
}

/** Failed rolls seen this session, newest first; dismissed ones are dropped. */
export const failures: Failure[] = [];

export function noteFailures(events: readonly GameEvent[]): void {
  for (const e of events) {
    if (e.type !== "rollUpdated" || e.change !== "closeMoxie") continue;
    const margin = e.roll.outcome?.margin;
    if (margin === undefined || margin >= 0 || failures.some((f) => f.rollId === e.roll.id)) continue;
    failures.unshift({ rollId: e.roll.id, characterId: e.roll.characterId, action: e.roll.action, missing: -margin });
    failures.length = Math.min(failures.length, 10);
  }
}

/** Suggested rows: spread deterministically by roll id, so they don't change on redraw. */
export function suggested(rollId: number, missing: number, rows: readonly Consequence[] = CONSEQUENCES): Set<string> {
  const out = new Set<string>();
  for (let i = 0; out.size < Math.min(missing, rows.length) && i < rows.length * 2; i++) out.add(rows[(rollId * 7 + i * 3) % rows.length]?.id ?? "");
  return out;
}

export function consequenceAction(c: Consequence, characterId: CharacterId, reason: string): Action | undefined {
  const e = c.effect;
  if (!e) return undefined;
  switch (e.kind) {
    case "wound":
      return { type: "applyWound", by: GM, characterId, wound: "generic", reason };
    case "treason":
      return { type: "adjustTreason", by: GM, characterId, delta: e.delta, reason };
    case "xp":
      return { type: "adjustXp", by: GM, characterId, delta: e.delta, reason };
    case "moxie":
      return { type: "adjustMoxie", by: GM, characterId, delta: e.delta, reason };
    case "correction":
      return { type: "applyCorrection", by: GM, characterId, correction: e.correction, ...(e.correction === "fine" && { amount: 50 }) };
  }
}

export function consequencePanel(state: GameState, submit: (a: Action) => void, rerender: () => void): HTMLElement | "" {
  const shown = failures.filter((f) => state.characters[f.characterId]).slice(0, 3);
  if (shown.length === 0) return "";
  const mark = assistLevels(state).rulings !== "quiet";
  return h(
    "div",
    { class: "consequences" },
    ...shown.map((f) => {
      const c = state.characters[f.characterId];
      const picks = mark ? suggested(f.rollId, f.missing) : new Set<string>();
      return h(
        "details",
        { open: true, "data-roll": String(f.rollId) },
        h("summary", {}, `${c?.name ?? "?"} failed "${f.action}" by ${String(f.missing)}: pick ${String(f.missing)} consequence${f.missing === 1 ? "" : "s"} (p28)`),
        h(
          "table",
          { class: "summary" },
          ...CONSEQUENCES.map((row) => {
            const action = consequenceAction(row, f.characterId, `consequence of roll #${String(f.rollId)}`);
            return h(
              "tr",
              { class: picks.has(row.id) ? "suggested" : "" },
              h("td", {}, picks.has(row.id) ? "★ " : "", row.label),
              h("td", {}, action ? h("button", { type: "button", onclick: () => submit(action) }, "Apply") : h("span", { class: "meta" }, "narrate")),
            );
          }),
        ),
        h(
          "button",
          {
            type: "button",
            onclick: () => {
              failures.splice(failures.indexOf(f), 1);
              rerender();
            },
          },
          "Done",
        ),
      );
    }),
  );
}

// --- queued trigger events --------------------------------------------------------------------------------

export function queuedFor(state: GameState, area: Area): EventCard[] {
  return state.events.queued.filter((q) => q.trigger && TRIGGERS[q.trigger.kind].area === area);
}

/** Queued cards with the trigger's moot point, for the feed or a panel. */
export function queuedCards(state: GameState, cards: readonly EventCard[], submit: (a: Action) => void): HTMLElement | "" {
  if (cards.length === 0) return "";
  return h(
    "ul",
    { class: "slots queued" },
    ...cards.map((c) => {
      const li = eventCard(state, c, submit, true);
      if (c.trigger) li.prepend(h("div", { class: "meta" }, `Prepared because of ${c.trigger.kind.replace(/_/g, " ")}. Stays queued until you run or discard it, or until ${TRIGGERS[c.trigger.kind].moot}.`));
      return li;
    }),
  );
}

// --- oracle -----------------------------------------------------------------------------------------------

const oracleUi = { likelihood: "even" as Likelihood };

export function oraclePanel(state: GameState, submit: (a: Action) => void): HTMLElement {
  const question = h("input", { type: "text", maxlength: 300, placeholder: "Is the door locked?", "aria-label": "Oracle question" });
  const likely = h("select", { "aria-label": "Likelihood" }, ...options(LIKELIHOODS.map((l): [string, string] => [l, LIKELIHOOD_LABELS[l]]), oracleUi.likelihood));
  likely.addEventListener("change", () => (oracleUi.likelihood = likely.value as Likelihood));
  const ask = () => submit({ type: "askOracle", by: GM, question: question.value, likelihood: oracleUi.likelihood });
  question.addEventListener("keydown", (e) => e.key === "Enter" && ask());
  return h(
    "div",
    {},
    h("div", { class: "actions" }, question, likely, h("button", { type: "button", onclick: ask }, "Ask")),
    h("p", { class: "meta" }, "For open questions you'd rather not decide alone. Only you see the answers."),
    h("ol", { class: "oracle", reversed: true }, ...[...state.oracle].reverse().slice(0, 5).map((o) => h("li", {}, h("strong", {}, o.answer), ` — ${o.question || "(no question)"} (${LIKELIHOOD_LABELS[o.likelihood]}, ${String(o.roll)})`))),
  );
}

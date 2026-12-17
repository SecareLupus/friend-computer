import {
  CLEARANCES,
  flagName,
  fullName,
  initiativeOrder,
  woundPenalty,
  WOUNDS,
  type Action,
  type Character,
  type Clearance,
  type CombatantSpec,
  type Correction,
  type GameState,
  type Wound,
} from "@friend-computer/core";
import { illegalItems } from "./catalogue.js";
import { h, options } from "./dom.js";

/** GM controls for Phase C: character consequences, combat, and player requests. */

export interface PlayContext {
  readonly state: GameState;
  readonly submit: (action: Action) => Promise<void>;
  readonly nameOfPlayer: (id: string) => string;
  /** Put a cover action into the roll request form. */
  readonly prefillRoll: (characterId: string, action: string) => void;
}

const GM = { kind: "gm" } as const;

const CORRECTIONS: readonly (readonly [Correction, string])[] = [
  ["warning", "Verbal warning (+1 flag, Hurt)"],
  ["throttling", "Coretech throttling (−1 initiative group)"],
  ["fine", "XP fine"],
  ["prescription", "Mandatory prescription (note only)"],
  ["publicHating", "Public hating (+Violence button)"],
  ["brainscrub", "Brainscrub (Brains 0, others −1)"],
  ["execution", "Summary execution"],
  ["deletion", "Deletion (no clones remain)"],
];

/** One-line status: wounds, flags, Moxie, Losing It, death. */
export function characterStatus(c: Character): string {
  const wounds = WOUNDS.filter((w) => c.wounds[w]);
  const parts = [
    c.wounds.dead ? (c.clonesRemaining > 0 ? "DEAD (new clone available)" : "DEAD-DEAD") : wounds.length > 0 ? `${wounds.join(", ")} (−${String(woundPenalty(c.wounds))} NODE)` : "Fine",
    `Moxie ${String(c.moxie)}`,
    `${String(c.treasonStars)}★ ${flagName(c.treasonStars)}`,
    `XP ${String(c.xp)}`,
    `clones left ${String(c.clonesRemaining)}`,
    c.throttled ? `throttled ${String(c.throttled)}` : "",
    c.losingIt ? `LOSING IT: ${c.losingIt}` : "",
    (() => {
      const illegal = illegalItems(c);
      return illegal.length > 0 ? `ILLEGAL: ${illegal.map((g) => g.name).join(", ")}` : "";
    })(),
  ];
  return parts.filter(Boolean).join(" · ");
}

/** The consequence controls under a character in the list. */
export function characterControls(ctx: PlayContext, c: Character): HTMLElement {
  const go = (a: Action) => void ctx.submit(a);
  const reason = h("input", { placeholder: "reason (optional, logged)", maxlength: 300, class: "reason" });
  const why = () => (reason.value.trim() === "" ? {} : { reason: reason.value.trim() });
  const delta = (type: "adjustMoxie" | "adjustXp" | "adjustTreason", n: number, label: string) =>
    h("button", { type: "button", onclick: () => go({ type, by: GM, characterId: c.id, delta: n, ...why() }) }, label);

  const wound = h("select", {}, ...options([["generic", "generic"], ...WOUNDS.map((w): [string, string] => [w, w])]));
  const correction = h("select", {}, ...options(CORRECTIONS));
  const corrDetail = h("input", { placeholder: "XP / new button", maxlength: 300 });
  const xp = h("input", { type: "number", value: 100, min: 1, step: 50, class: "num" });

  const rows: HTMLElement[] = [
    h(
      "div",
      { class: "actions" },
      "Wound ",
      wound,
      h("button", { type: "button", onclick: () => go({ type: "applyWound", by: GM, characterId: c.id, wound: wound.value as Wound | "generic", ...why() }) }, "Apply"),
      h("button", { type: "button", onclick: () => go({ type: "healWounds", by: GM, characterId: c.id, count: 1, ...why() }) }, "Heal 1"),
    ),
    h("div", { class: "actions" }, "Moxie ", delta("adjustMoxie", -2, "−2"), delta("adjustMoxie", -1, "−1"), delta("adjustMoxie", 1, "+1"), delta("adjustMoxie", 2, "+2")),
    h(
      "div",
      { class: "actions" },
      "XP ",
      xp,
      h("button", { type: "button", onclick: () => go({ type: "adjustXp", by: GM, characterId: c.id, delta: -Number(xp.value), ...why() }) }, "Fine"),
      h("button", { type: "button", onclick: () => go({ type: "adjustXp", by: GM, characterId: c.id, delta: Number(xp.value), ...why() }) }, "Award"),
      " Stars ",
      delta("adjustTreason", -1, "−1"),
      delta("adjustTreason", 1, "+1"),
    ),
    h(
      "div",
      { class: "actions" },
      correction,
      corrDetail,
      h(
        "button",
        {
          type: "button",
          class: "danger",
          onclick: () => {
            const kind = correction.value as Correction;
            const detail = corrDetail.value.trim();
            go({
              type: "applyCorrection",
              by: GM,
              characterId: c.id,
              correction: kind,
              ...(kind === "fine" && { amount: Number(detail) }),
              ...(kind === "publicHating" && { button: detail }),
              ...(kind !== "fine" && kind !== "publicHating" && detail !== "" && { note: detail }),
            });
          },
        },
        "Correct",
      ),
    ),
    reason,
  ];

  if (c.moxie === 0 && !c.losingIt && !c.wounds.dead) {
    const buttons = [...c.buttons.violence.map((b) => `Violence: ${b}`), ...c.buttons.treason.map((b) => `Treason: ${b}`)];
    const values = [...c.buttons.violence, ...c.buttons.treason];
    const pick = h("select", {}, ...options(values.map((v, i): [string, string] => [v, buttons[i] ?? v])));
    rows.unshift(
      h(
        "div",
        { class: "prompt" },
        values.length > 0 ? `${c.name} is at 0 Moxie: pick a button to Lose It on ` : `${c.name} is at 0 Moxie but has no buttons recorded.`,
        values.length > 0 ? pick : "",
        values.length > 0 ? h("button", { type: "button", class: "primary", onclick: () => go({ type: "startLosingIt", by: GM, characterId: c.id, button: pick.value }) }, "Lose It") : "",
      ),
    );
  }
  if (c.wounds.dead && c.clonesRemaining > 0) {
    rows.unshift(
      h(
        "div",
        { class: "prompt" },
        `${fullName(c)} is dead. `,
        h("button", { type: "button", class: "primary", onclick: () => go({ type: "newClone", by: GM, characterId: c.id }) }, `Decant clone #${String(c.cloneNumber + 1)}`),
      ),
    );
  }
  return h("details", { class: "controls" }, h("summary", {}, "Consequences"), ...rows);
}

// --- Combat --------------------------------------------------------------------------------

/** NPC lines: `name | clearance`. Exported for tests. */
export function parseNpcLines(text: string): CombatantSpec[] | string {
  const specs: CombatantSpec[] = [];
  for (const [i, raw] of text.split("\n").entries()) {
    const line = raw.trim();
    if (line === "") continue;
    const [name = "", clearance = "red"] = line.split("|").map((p) => p.trim());
    if (name === "") return `line ${String(i + 1)}: NPC needs a name`;
    if (!(CLEARANCES as readonly string[]).includes(clearance.toLowerCase())) return `line ${String(i + 1)}: unknown clearance ${clearance}`;
    specs.push({ name, clearance: clearance.toLowerCase() as Clearance });
  }
  return specs;
}

export function combatPanel(ctx: PlayContext, onError: (message: string) => void): HTMLElement {
  const s = ctx.state;
  const combat = s.combat;
  if (!combat) {
    const boxes = Object.values(s.characters)
      .filter((c) => !c.wounds.dead)
      .map((c) => h("label", { class: "inline" }, h("input", { type: "checkbox", value: c.id, checked: true }), fullName(c)));
    const npcs = h("textarea", { rows: 2, placeholder: "NPCs, one per line: Scrubot | red" });
    return h(
      "div",
      {},
      h("p", { class: "meta" }, "Seat order = the order ticked below (table order, clockwise). First seat starts round 1."),
      h("div", { class: "gear" }, ...boxes),
      npcs,
      h(
        "button",
        {
          type: "button",
          onclick: () => {
            const chars: CombatantSpec[] = boxes.flatMap((b) => {
              const input = b.querySelector("input");
              return input?.checked ? [{ characterId: input.value }] : [];
            });
            const parsed = parseNpcLines(npcs.value);
            if (typeof parsed === "string") return onError(parsed);
            void ctx.submit({ type: "startCombat", by: GM, combatants: [...chars, ...parsed] });
          },
        },
        "Start combat",
      ),
    );
  }
  const byId = new Map(combat.combatants.map((c) => [c.id, c]));
  const groups = initiativeOrder(combat, s.characters);
  return h(
    "div",
    {},
    h("p", {}, h("strong", {}, `Round ${String(combat.round)}`), combat.computerFirst ? " — the Computer acts first" : "", combat.computerFirstNext ? " · Computer symbol rolled: it goes first next round" : ""),
    h(
      "ol",
      { class: "initiative" },
      ...groups.map((g) =>
        h(
          "li",
          {},
          h("strong", {}, g.label),
          ": ",
          ...g.combatantIds.flatMap((id, i) => {
            const c = byId.get(id);
            if (!c) return [];
            const bump = h("input", { type: "number", min: 0, max: 5, value: c.bump, class: "num", title: "bump (−1 NODE per step)" });
            bump.addEventListener("change", () => void ctx.submit({ type: "setBump", by: GM, combatantId: c.id, bump: Number(bump.value) }));
            return [i > 0 ? " · " : "", c.name, c.bump > 0 ? ` (+${String(c.bump)})` : "", " ", bump];
          }),
        ),
      ),
    ),
    h(
      "div",
      { class: "actions" },
      h("button", { type: "button", class: "primary", onclick: () => void ctx.submit({ type: "nextRound", by: GM }) }, "Next round"),
      h(
        "label",
        { class: "inline" },
        h("input", {
          type: "checkbox",
          checked: combat.computerFirst,
          onchange: (e: Event) => void ctx.submit({ type: "setComputerFirst", by: GM, value: (e.currentTarget as HTMLInputElement).checked }),
        }),
        "Computer first this round",
      ),
      h("button", { type: "button", class: "danger", onclick: () => void ctx.submit({ type: "endCombat", by: GM }) }, "End combat"),
    ),
  );
}

// --- Requests: accusations, mutant powers, favours --------------------------------------------

export function requestCards(ctx: PlayContext): HTMLElement[] {
  const s = ctx.state;
  const name = (id: string) => {
    const c = s.characters[id];
    return c ? fullName(c) : id;
  };
  const go = (a: Action) => () => void ctx.submit(a);
  const cards: HTMLElement[] = [];

  for (const a of s.accusations) {
    const stars = h("input", { type: "number", min: 1, max: 5, value: 1, class: "num" });
    const verdict = (v: "upheld" | "backfired" | "dismissed") => () =>
      void ctx.submit({ type: "resolveAccusation", by: GM, accusationId: a.id, verdict: v, stars: Number(stars.value) });
    cards.push(
      h(
        "li",
        {},
        h("strong", {}, `Accusation #${String(a.id)}${a.private ? " (private report)" : ""}`),
        h("div", {}, `${name(a.accuserId)} accuses ${name(a.accusedId)}: ${a.charge}`),
        h("div", { class: "meta" }, a.evidence ? `Evidence: ${a.evidence}` : "No evidence offered: upholding without evidence should backfire (p46)."),
        a.sameClearance ? h("div", { class: "meta" }, "Same clearance: the Computer decides. Clever works; lame doesn't.") : "",
        h(
          "div",
          { class: "actions" },
          stars,
          "★ ",
          h("button", { type: "button", class: "primary", onclick: verdict("upheld") }, "Uphold"),
          h("button", { type: "button", onclick: verdict("backfired") }, "Backfire on accuser"),
          h("button", { type: "button", onclick: verdict("dismissed") }, "Dismiss"),
        ),
      ),
    );
  }

  for (const u of s.powerUses) {
    const note = h("input", { placeholder: "what happened (sent to the player)", maxlength: 500 });
    cards.push(
      h(
        "li",
        {},
        h("strong", {}, `Mutant power #${String(u.id)}: ${name(u.characterId)}`),
        h("div", {}, `${u.power} → ${u.target} · ${String(u.moxie)} Moxie spent`),
        h("div", { class: "meta" }, `Cover action (always fails; its roll sets how well the power works): ${u.cover}`),
        h(
          "div",
          { class: "actions" },
          h("button", { type: "button", onclick: () => ctx.prefillRoll(u.characterId, u.cover) }, "Set up cover roll"),
          note,
          h("button", { type: "button", class: "primary", onclick: () => void ctx.submit({ type: "closePower", by: GM, powerUseId: u.id, ...(note.value.trim() !== "" && { note: note.value.trim() }) }) }, "Close"),
        ),
      ),
    );
  }

  for (const f of s.favours) {
    const c = s.characters[f.characterId];
    const cost = h("input", { type: "number", min: 1, max: 5, value: f.cost ?? f.typicalCost ?? 2, class: "num", "aria-label": `Favour #${String(f.id)} price` });
    const reason = h("input", { placeholder: "reason (optional)", maxlength: 300 });
    const source = f.source === "serviceGroup" ? "service group" : "secret society";
    cards.push(
      h(
        "li",
        {},
        h("strong", {}, `Favour #${String(f.id)}: ${name(f.characterId)} asks their ${source}`),
        h("div", {}, f.request),
        f.typicalCost !== undefined ? h("div", { class: "meta" }, `From their menu: usually ${String(f.typicalCost)} Moxie. Your call (p84).`) : "",
        f.phase === "priced"
          ? h(
              "div",
              { class: "actions" },
              `Priced at ${String(f.cost)} Moxie; waiting for the player.`,
              c?.owner === undefined ? h("button", { type: "button", onclick: go({ type: "acceptFavour", by: GM, favourId: f.id }) }, "Pay for them") : "",
              h("button", { type: "button", class: "danger", onclick: go({ type: "refuseFavour", by: GM, favourId: f.id }) }, "Withdraw"),
            )
          : h(
              "div",
              { class: "actions" },
              cost,
              h("button", { type: "button", class: "primary", onclick: () => void ctx.submit({ type: "priceFavour", by: GM, favourId: f.id, cost: Number(cost.value) }) }, "Name price"),
              reason,
              h("button", { type: "button", class: "danger", onclick: () => void ctx.submit({ type: "refuseFavour", by: GM, favourId: f.id, ...(reason.value.trim() !== "" && { reason: reason.value.trim() }) }) }, "Refuse"),
            ),
      ),
    );
  }
  return cards;
}

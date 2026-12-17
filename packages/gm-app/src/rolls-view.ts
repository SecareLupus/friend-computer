import { DIFFICULTY_LADDER, evenOdds } from "./rulings-view.js";
import {
  dieSuccesses,
  fullName,
  SKILL_LABELS,
  SKILLS,
  STAT_LABELS,
  STATS,
  type Action,
  type Character,
  type GameState,
  type ItemEffectView,
  type RollSession,
  type Skill,
  type Stat,
} from "@friend-computer/core";
import { itemEffects } from "./catalogue.js";
import { describeTerms } from "./describe.js";
import { h, options } from "./dom.js";

export interface RollContext {
  readonly state: GameState;
  readonly submit: (action: Action) => Promise<void>;
}

const GM = { kind: "gm" } as const;
const statOptions = STATS.map((s): [string, string] => [s, STAT_LABELS[s]]);
const skillOptions = SKILLS.map((s): [string, string] => [s, SKILL_LABELS[s]]);

/** Best armour Level a character wears, ignoring attack types (for display). */
export function armourOf(c: Character | undefined): number {
  if (!c) return 0;
  return Math.max(0, ...c.gear.filter((g) => g.kind === "armour").map((g) => g.level));
}

// --- Request form -------------------------------------------------------------------------

export function requestForm(ctx: RollContext): HTMLFormElement {
  const characters = Object.values(ctx.state.characters);
  const charOptions = characters.map((c): [string, string] => [c.id, fullName(c)]);
  const armour = h("input", { name: "armour", type: "number", min: 0, max: 10, placeholder: "auto" });
  const target = h("select", { name: "targetId" }, ...options([["", "— none —"], ...charOptions]));
  const effect = h("select", { name: "effect" }, ...options([["none", "No effect"], ["attack", "Attack: success wounds the target"], ["heal", "Heal: success heals the target"]]));
  target.addEventListener("change", () => {
    if (target.value !== "" && effect.value === "none") effect.value = "attack";
  });
  // Difficulty: the book's ladder (p27), and an even-odds suggestion for this NODE (ours).
  const difficulty = h("input", { name: "difficulty", type: "number", value: 2, min: 1, max: 10, required: true });
  const ladder = h("select", { "aria-label": "Difficulty ladder" }, ...options([["", "Ladder…"], ...DIFFICULTY_LADDER.map(([n, l]): [string, string] => [String(n), `${String(n)}: ${l}`])]));
  ladder.addEventListener("change", () => {
    if (ladder.value !== "") difficulty.value = ladder.value;
    ladder.value = "";
  });
  const suggest = h("button", {
    type: "button",
    title: "About even odds for this Troubleshooter's Stat + Skill",
    onclick: () => {
      const f = new FormData(form);
      const c = ctx.state.characters[String(f.get("characterId"))];
      if (!c) return;
      difficulty.value = String(evenOdds(c.stats[f.get("stat") as Stat] + c.skills[f.get("skill") as Skill]));
    },
  }, "Suggest");

  const form = h(
    "form",
    { class: "request-form" },
    h("label", {}, "Troubleshooter", h("select", { name: "characterId", required: true }, ...options(charOptions))),
    h("label", {}, "Action", h("input", { name: "action", required: true, maxlength: 300, placeholder: "Shoot the malfunctioning scrubot" })),
    h(
      "div",
      { class: "grid" },
      h("label", {}, "Stat", h("select", { name: "stat" }, ...options(statOptions, "violence"))),
      h("label", {}, "Skill", h("select", { name: "skill" }, ...options(skillOptions, "guns"))),
      h("label", {}, "Difficulty", difficulty, ladder, suggest),
      h("label", {}, "Target", target),
      h("label", {}, "…or NPC target", h("input", { name: "targetNpc", maxlength: 80, placeholder: "Scrubot" })),
      h("label", {}, "Effect", effect),
      h("label", { title: "Blank: worked out from the target's armour and the weapons declared" }, "Armour (blank = auto)", armour),
      h("label", {}, "± successes", h("input", { name: "successModifier", type: "number", value: 0, min: -10, max: 10 })),
      h("label", {}, "Situational NODE penalty", h("input", { name: "situational", type: "number", value: 0, min: 0, max: 10 })),
    ),
    h("label", { class: "inline" }, h("input", { name: "secret", type: "checkbox" }), "Secret roll: I roll, the player learns only what they'd know"),
    h("label", { class: "inline" }, h("input", { name: "difficultyHidden", type: "checkbox" }), "Hide the Difficulty"),
    h("button", { type: "submit", disabled: characters.length === 0 }, "Request roll"),
  );
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const f = new FormData(form);
    const str = (k: string) => String(f.get(k) ?? "");
    const targetId = str("targetId");
    const targetNpc = str("targetNpc").trim();
    const armourText = str("armour").trim();
    void ctx.submit({
      type: "requestRoll",
      by: GM,
      characterId: str("characterId"),
      action: str("action"),
      stat: str("stat") as Stat,
      skill: str("skill") as Skill,
      secret: f.get("secret") !== null,
      difficultyHidden: f.get("difficultyHidden") !== null,
      difficulty: Number(str("difficulty")),
      effect: str("effect") as "none" | "attack" | "heal",
      ...(armourText !== "" && { armour: Number(armourText) }),
      ...(targetNpc !== "" && { targetNpc }),
      successModifier: Number(str("successModifier")),
      situational: Number(str("situational")),
      ...(targetId !== "" && { targetId }),
    });
  });
  return form;
}

// --- Active rolls ---------------------------------------------------------------------------

export function rollCards(ctx: RollContext): HTMLElement[] {
  return ctx.state.rolls.map((r) => rollCard(ctx, r));
}

function rollCard(ctx: RollContext, r: RollSession): HTMLElement {
  const name = (id: string) => {
    const c = ctx.state.characters[id];
    return c ? fullName(c) : id;
  };
  const go = (action: Action) => () => void ctx.submit(action);
  const btn = (label: string, action: Action, cls = "") => h("button", { type: "button", class: cls, onclick: go(action) }, label);
  const roller = ctx.state.characters[r.characterId];
  const gmControlled = roller?.owner === undefined;

  const facts = h(
    "div",
    { class: "meta" },
    `${describeTerms(r.terms)} · DIFF ${String(r.difficulty)}${r.difficultyHidden ? " (hidden)" : ""}`,
    r.effect !== "none" ? ` · ${r.effect}` : "",
    r.targetId ? ` · target ${name(r.targetId)}, armour ${!r.armourAuto ? String(r.armour) : r.dice ? `${String(r.armour)} (from gear)` : "auto"}` : "",
    r.targetNpc ? ` · target ${r.targetNpc} (NPC), armour ${String(r.armour)}` : "",
    r.bump !== 0 ? ` · bump −${String(r.bump)} NODE` : "",
    r.successModifier !== 0 ? ` · ${r.successModifier > 0 ? "+" : ""}${String(r.successModifier)} successes` : "",
    r.situational !== 0 ? ` · −${String(r.situational)} NODE situational` : "",
  );

  const body: (Node | string)[] = [];
  const buttons: HTMLElement[] = [];
  // The Computer's die: the GM decides its lesson or correction (p28). A prepared one is queued at Lead/Help.
  if (r.dice?.computerAttention === true && !ctx.state.events.queued.some((q) => q.trigger?.kind === "computer_attention" && q.trigger.characterId === r.characterId)) {
    buttons.push(btn("⚠ Suggest The Computer's correction", { type: "drawEvent", by: GM, where: { at: "floor" }, topic: "computer_attention", characterId: r.characterId }));
  }
  switch (r.phase) {
    case "requested":
      body.push(gmControlled ? "GM-controlled: accept on their behalf." : "Waiting for the player to accept or counter.");
      buttons.push(btn("Accept for them", { type: "acceptRoll", by: GM, rollId: r.id }));
      break;
    case "countered": {
      const c = r.counter;
      if (c) body.push(h("p", { class: "counter" }, `Counter-proposal: ${describeTerms(c)} — “${c.reason}”`));
      const diff = h("input", { type: "number", value: r.difficulty, min: 1, max: 10, title: "Difficulty if you accept" });
      // D17: nudge toward accepting a good justification, never force it.
      buttons.push(
        h(
          "button",
          { type: "button", class: "primary", onclick: () => void ctx.submit({ type: "answerCounter", by: GM, rollId: r.id, accept: true, difficulty: Number(diff.value) }) },
          "Accept their roll",
        ),
        h("label", { class: "inline" }, "at DIFF", diff),
        btn("Keep mine", { type: "answerCounter", by: GM, rollId: r.id, accept: false }),
      );
      body.push(h("p", { class: "meta" }, "Good reasons deserve a yes. You may raise the DIFF if their roll fits the situation worse."));
      break;
    }
    case "agreed": {
      if (!roller) break;
      body.push(gmControlled ? "GM-controlled: pick gear and roll." : "Waiting for the player to add gear.");
      const gear = [...roller.gear, ...roller.secret.treasonousGear].filter((g) => g.kind !== "armour");
      const boxes = gear.map((g) => h("label", { class: "inline" }, h("input", { type: "checkbox", value: g.id }), `${g.name} (+${String(g.level)})`));
      body.push(h("div", { class: "gear" }, ...boxes));
      buttons.push(
        h(
          "button",
          {
            type: "button",
            onclick: () => {
              const gearIds = boxes.flatMap((b) => {
                const input = b.querySelector("input");
                return input?.checked ? [input.value] : [];
              });
              void ctx.submit({ type: "declareGear", by: GM, rollId: r.id, gearIds });
            },
          },
          gmControlled ? "Roll" : "Roll for them",
        ),
      );
      break;
    }
    case "awaitingOutcome":
      body.push(diceLine(r), ...effectLines(roller, r), h("p", {}, "Secret roll. Tell the player what their character believes happened:"));
      buttons.push(
        btn("They think it worked", { type: "tellOutcome", by: GM, rollId: r.id, outcome: "success" }),
        btn("They think it failed", { type: "tellOutcome", by: GM, rollId: r.id, outcome: "failure" }),
      );
      break;
    case "moxie": {
      body.push(diceLine(r), ...effectLines(roller, r));
      if (r.perceived) body.push(h("p", { class: "meta" }, `Player was told: ${r.perceived}`));
      const turn = r.moxieOrder[r.moxieTurn];
      body.push(h("p", {}, turn ? `Moxie: ${name(turn)}'s turn.` : "Moxie: open to anyone."));
      for (const s of r.spends) body.push(h("div", { class: "meta" }, `${name(s.characterId)} spent ${String(s.spent)} Moxie (${s.direction})`));
      buttons.push(btn("Close Moxie & resolve", { type: "closeMoxie", by: GM, rollId: r.id }, "primary"));
      break;
    }
    case "resolved":
    case "cancelled":
      break;
  }
  buttons.push(btn("Cancel", { type: "cancelRoll", by: GM, rollId: r.id }, "danger"));

  return h(
    "li",
    { class: `roll phase-${r.phase}` },
    h("div", {}, h("strong", {}, `#${String(r.id)} ${name(r.characterId)}`), ` — ${r.action} `, h("span", { class: "phase" }, r.phase)),
    facts,
    ...body,
    h("div", { class: "actions" }, ...buttons),
  );
}

/**
 * Declared items' effects (pp. 29, 37), for the GM to apply: the Success effect if the roll
 * meets the DIFF, the Treason effect if it fails. The current outcome is highlighted.
 */
/** Declared gear effects for every roll in play, as data (the VTT's Rolls tab, M3.5). */
export function itemEffectViews(state: GameState): Record<string, ItemEffectView[]> {
  const out: Record<string, ItemEffectView[]> = {};
  for (const r of state.rolls) {
    const c = state.characters[r.characterId];
    if (!c || r.gearIds.length === 0) continue;
    const declared = [...c.gear, ...c.secret.treasonousGear].filter((g) => r.gearIds.includes(g.id));
    out[String(r.id)] = itemEffects(declared).map((e) => ({ name: e.name, ...(e.success && { success: e.success }), ...(e.treason && { treason: e.treason }) }));
  }
  return out;
}

function effectLines(roller: Character | undefined, r: RollSession): HTMLElement[] {
  if (!roller) return [];
  const declared = [...roller.gear, ...roller.secret.treasonousGear].filter((g) => r.gearIds.includes(g.id));
  const ok = r.outcome?.succeeded;
  return itemEffects(declared).map((e) =>
    h(
      "div",
      { class: "meta item-effect" },
      `${e.name}: `,
      e.success ? h("span", { class: ok === true ? "live" : "" }, `S: ${e.success} `) : "",
      e.treason ? h("span", { class: ok === false ? "live" : "" }, `T: ${e.treason}`) : "",
    ),
  );
}

function diceLine(r: RollSession): HTMLElement {
  const d = r.dice;
  if (!d) return h("div", {});
  const ok = dieSuccesses(d);
  const faces = d.faces.map((f, i) =>
    h("span", { class: `die${ok[i] ? " hit" : ""}${d.flipped[i] ? " flipped" : ""}${i === d.faces.length - 1 ? " computer" : ""}` }, String(f)),
  );
  const o = r.outcome;
  return h(
    "div",
    { class: "dice" },
    `NODE ${String(d.node)}: `,
    ...faces,
    o ? ` → ${String(o.net)} net (${o.succeeded ? "success" : "failure"}, margin ${o.margin >= 0 ? "+" : ""}${String(o.margin)})` : "",
    d.computerAttention ? h("span", { class: "attention" }, " ⚠ Computer attention") : "",
  );
}

/** Fill the request form for a character and action (e.g. a mutant power's cover action). */
export function prefillRequest(form: HTMLFormElement | null, characterId: string, action: string): void {
  if (!form) return;
  const set = (name: string, value: string) => {
    const el = form.querySelector<HTMLInputElement | HTMLSelectElement>(`[name="${name}"]`);
    if (el) el.value = value;
  };
  set("characterId", characterId);
  set("action", action);
  set("targetId", "");
  set("effect", "none");
  form.querySelector<HTMLInputElement>('[name="action"]')?.focus();
}

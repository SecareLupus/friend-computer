import { describe, expect, it } from "vitest";
import { apply, blankCharacter, createGameState, type Action, type GameState, type GmView } from "@friend-computer/core";
import { Buttons, gmPanel, type FieldReader } from "./gm-panel.js";
import { rollsHtml, rulingsHtml } from "./gm-play.js";

const gm = { kind: "gm" } as const;
const feed = { levels: {}, auto: {}, obligations: [], ideas: [], hints: [], topline: [], reports: [] } as unknown as GmView["feed"];

function run(state: GameState, ...actions: Action[]): GameState {
  let s = state;
  for (const a of actions) {
    const r = apply(s, a);
    if (!r.ok) throw new Error(`${a.type}: ${r.error}`);
    s = r.state;
  }
  return s;
}
const reader = (fields: Record<string, string | boolean | string[]>): FieldReader => ({
  value: (n) => String(fields[n] ?? ""),
  checked: (n) => fields[n] === true,
  all: (n) => (Array.isArray(fields[n]) ? (fields[n] as string[]) : []),
});
const setup = () =>
  run(
    createGameState("p"),
    { type: "createCharacter", by: gm, data: { ...blankCharacter("Ann <b>"), owner: "p1" } },
    { type: "createCharacter", by: gm, data: blankCharacter("Bot") },
  );
const view = (state: GameState, over: Partial<GmView> = {}): GmView => ({ state, feed, failures: [], itemEffects: {}, ...over });

describe("the GM panel's Rolls tab (M3.5)", () => {
  it("the request form builds a requestRoll from its fields", () => {
    const b = new Buttons();
    const html = rollsHtml(b, view(setup()));
    expect(html).toContain("Ann &lt;b&gt;");
    expect(html).not.toContain("Ann <b>");
    const request = b.list.find((x) => x.label === "Request roll");
    const action = request?.fill?.(reader({ characterId: "c1", action: "Talk", stat: "chutzpah", skill: "bluff", difficulty: "3", effect: "none", secret: true, targetId: "c2" }));
    expect(action).toMatchObject({ type: "requestRoll", characterId: "c1", stat: "chutzpah", skill: "bluff", difficulty: 3, secret: true, difficultyHidden: false, targetId: "c2" });
    // It is a real engine action.
    expect(apply(setup(), action!).ok).toBe(true);
  });

  it("a GM-controlled roll goes accept → roll (with gear) → close Moxie, every step from the panel's buttons", () => {
    let s = run(setup(), { type: "requestRoll", by: gm, characterId: "c2", action: "Fix it", stat: "brains", skill: "engineer", secret: false, difficulty: 1, effect: "none", successModifier: 0, situational: 0 });
    const step = (label: string, fields: Record<string, string | boolean | string[]> = {}) => {
      const b = new Buttons();
      rollsHtml(b, view(s));
      const btn = b.list.find((x) => x.label === label);
      if (!btn) throw new Error(`no ${label}: ${b.list.map((x) => x.label).join(", ")}`);
      const a = btn.action ?? btn.fill?.(reader(fields));
      s = run(s, a!);
    };
    step("Accept for them");
    step("Roll", { gear: [] });
    expect(s.rolls[0]?.phase).toBe("moxie");
    expect(rollsHtml(new Buttons(), view(s))).toContain("NODE");
    step("Close Moxie & resolve");
    expect(s.rolls.filter((r) => r.phase !== "resolved")).toEqual([]);
    expect(rollsHtml(new Buttons(), view(s))).toContain("No rolls in play.");
  });

  it("tab counts show where something waits", () => {
    const s = run(setup(), { type: "requestRoll", by: gm, characterId: "c1", action: "x", stat: "brains", skill: "engineer", secret: false, difficulty: 1, effect: "none", successModifier: 0, situational: 0 });
    expect(gmPanel(view(s), true).html).toContain(">Rolls (1)<");
    expect(gmPanel(view(s), true, "rolls").html).toContain('data-form="roll-1"');
  });
});

describe("the GM panel's Rulings tab (M3.5)", () => {
  it("failures: the table with suggestions, Apply buttons carrying their actions, Done as a console command", () => {
    const s = setup();
    const b = new Buttons();
    const html = rulingsHtml(
      b,
      view(s, {
        failures: [
          {
            rollId: 4,
            characterId: "c1",
            action: "Talk <past>",
            missing: 2,
            rows: [
              { id: "hurt", label: "Get hurt", suggested: true, action: { type: "applyWound", by: gm, characterId: "c1", wound: "generic", reason: "r" } },
              { id: "lose", label: "Lose the thing", suggested: false },
            ],
          },
        ],
      }),
    );
    expect(html).toContain('failed "Talk &lt;past&gt;" by 2: pick 2 consequences');
    expect(html).toContain('<tr class="fc-suggested"><td>★ Get hurt</td>');
    expect(html).toContain("narrate");
    expect(b.list.map((x) => x.label)).toEqual(["Apply", "Done", "Ask", "Roll a detail"]);
    expect(b.list[1]?.command).toEqual({ name: "failureDone", id: "4" });
  });

  it("the oracle asks from its fields; answers are listed newest first", () => {
    let s = setup();
    const b = new Buttons();
    rulingsHtml(b, view(s));
    const ask = b.list.find((x) => x.label === "Ask")?.fill?.(reader({ question: "Is it <locked>?", likelihood: "likely" }));
    s = run(s, ask!);
    const html = rulingsHtml(new Buttons(), view(s));
    expect(html).toContain("Is it &lt;locked&gt;?");
    expect(html).toMatch(/<strong>(Yes|No)/);
  });
});

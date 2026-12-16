import { describe, expect, it } from "vitest";
import { applyFilter, Expander, fnv1a, validGrammar, type Grammar } from "./grammar.js";
import { RngCursor, seedRng } from "./rng.js";

const g: Grammar = {
  start: [{ value: "{greeting}, {@name}! {@name} again. {$colour} {$colour} {$colour}", weight: 1 }],
  greeting: [{ value: "hello", weight: 1 }],
  name: [{ value: "Ann", weight: 1 }, { value: "Ben", weight: 1 }, { value: "Cal", weight: 1 }],
  colour: [{ value: "red", weight: 1 }, { value: "orange", weight: 1 }, { value: "yellow", weight: 1 }],
  mixed: [{ value: "human", weight: 1 }, { value: "machine", weight: 1000, ai: true }],
  onlyAi: [{ value: "machine", weight: 1, ai: true }],
};
const ex = (seed = "s", memo: Record<string, string> = {}, opts = {}) => new Expander(g, new RngCursor(seedRng(seed)), memo, opts);

describe("grammar engine (SMG-compatible)", () => {
  it("memoised names repeat; unique picks don't repeat until the rule runs out", () => {
    const out = ex().expand("{start}");
    const [, name] = /hello, (\w+)! (\w+) again/.exec(out) ?? [];
    expect(out).toContain(`${name ?? "?"}! ${name ?? "?"} again`);
    const colours = out.split(". ")[1]?.split(" ") ?? [];
    expect(new Set(colours).size).toBe(3);
  });

  it("inputs override rules for memoised and unknown names; the resolver fills the rest and is memoised", () => {
    let calls = 0;
    const e = ex("s", { name: "Zed", who: "Pat" }, { resolve: (n: string) => (n.startsWith("place_") ? (calls++, `the ${n.slice(6)}`) : undefined) });
    const trace = { memoKeys: new Set<string>(), ai: false };
    expect(e.expand("{@name} {who} {place_vats} {place_vats} {missing}.", trace)).toBe("Zed Pat the vats the vats .");
    expect(calls).toBe(1);
    expect([...trace.memoKeys].sort()).toEqual(["name", "place_vats", "who"]);
  });

  it("filters", () => {
    expect(applyFilter("apple", "indefinite_article")).toBe("an apple");
    expect(applyFilter("bot", "capitalize")).toBe("Bot");
    expect(applyFilter("Bot", "downcase_first_letter")).toBe("bot");
    expect(ex().expand("{greeting.capitalize}")).toBe("Hello");
  });

  it("can leave AI-written choices out, and records when they were used", () => {
    const t = { memoKeys: new Set<string>(), ai: false };
    expect(ex("a", {}, { excludeAi: true }).expand("{mixed}", t)).toBe("human");
    expect(t.ai).toBe(false);
    const t2 = { memoKeys: new Set<string>(), ai: false };
    expect(ex("a", {}, { excludeAi: true }).expand("{onlyAi}", t2)).toBe("machine");
    expect(t2.ai).toBe(true);
  });

  it("is reproducible and bounded against recursion", () => {
    expect(ex("r").expand("{start}")).toBe(ex("r").expand("{start}"));
    const loop = new Expander({ a: [{ value: "x{a}", weight: 1 }] }, new RngCursor(seedRng("l")), {});
    expect(loop.expand("{a}").length).toBeLessThan(100);
  });

  it("validates untrusted grammars", () => {
    expect(validGrammar(g)).toBe(true);
    expect(validGrammar({ "bad name": [] })).toBe(false);
    expect(validGrammar({ a: [{ value: 3, weight: 1 }] })).toBe(false);
    expect(validGrammar({ a: [{ value: "x", weight: -1 }] })).toBe(false);
    expect(fnv1a("hello")).toBe("4f9f2cab");
  });
});

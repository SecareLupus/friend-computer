import type { RngCursor } from "./rng.js";

/**
 * A weighted, seeded text grammar (D10), compatible with the Paranoia Super Mission
 * Generator's data: rules are lists of weighted choices; templates reference rules as
 * `{rule}` (fresh each time), `{@rule}` (memoised: the same value everywhere) and
 * `{$rule}` (unique: no repeats until the rule runs out), with filters after dots
 * (`{rule.capitalize}`, `.downcase_first_letter`, `.indefinite_article`). A name that is
 * not a rule comes from the memo (inputs), then from the resolver.
 */

export interface GrammarChoice {
  readonly value: string;
  readonly weight: number;
  /** Known to be AI-written. */
  readonly ai?: boolean;
}
export type Grammar = Readonly<Record<string, readonly GrammarChoice[]>>;

export interface ExpandOptions {
  /** Leave out AI-written choices where a rule has others. */
  readonly excludeAi?: boolean;
  /** Names that are neither rules nor inputs, e.g. `place_foodVats`. Memoised. */
  readonly resolve?: (name: string) => string | undefined;
}

/** What one expansion drew on: memo keys it read or set, and whether AI content was used. */
export interface ExpandTrace {
  readonly memoKeys: Set<string>;
  ai: boolean;
}

const EXPR = /\{([@$]?[A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*)*)\}/g;
const MAX_DEPTH = 60;
const MAX_OUTPUT = 20000;

export function applyFilter(value: string, filter: string): string {
  if (filter === "capitalize") return value.charAt(0).toUpperCase() + value.slice(1);
  if (filter === "downcase_first_letter") return value.charAt(0).toLowerCase() + value.slice(1);
  if (filter === "indefinite_article") return `${/^[aeiou]/i.test(value.trim()) ? "an" : "a"} ${value}`;
  return value;
}

export class Expander {
  readonly memo: Record<string, string>;
  readonly #used = new Map<string, Set<number>>();
  constructor(
    readonly grammar: Grammar,
    readonly rng: RngCursor,
    memo: Readonly<Record<string, string>>,
    readonly options: ExpandOptions = {},
  ) {
    this.memo = { ...memo };
  }

  /** Expand a template, recording what it drew on. */
  expand(template: string, trace: ExpandTrace = { memoKeys: new Set(), ai: false }, depth = 0): string {
    if (depth > MAX_DEPTH) return "";
    const out = template.replace(EXPR, (_m, expr: string) => this.#expression(expr, trace, depth + 1));
    return out.length > MAX_OUTPUT ? out.slice(0, MAX_OUTPUT) : out;
  }

  #expression(expr: string, trace: ExpandTrace, depth: number): string {
    const [head = "", ...filters] = expr.split(".");
    const mode = head.startsWith("@") ? "memo" : head.startsWith("$") ? "unique" : "plain";
    const name = mode === "plain" ? head : head.slice(1);
    let value: string;
    const isRule = Object.prototype.hasOwnProperty.call(this.grammar, name);
    if (Object.prototype.hasOwnProperty.call(this.memo, name) && (mode === "memo" || !isRule)) {
      trace.memoKeys.add(name);
      value = this.memo[name] ?? "";
    } else if (isRule) {
      value = this.expand(this.#pick(name, mode === "unique", trace), trace, depth);
      if (mode === "memo") {
        this.memo[name] = value;
        trace.memoKeys.add(name);
      }
    } else {
      const resolved = this.options.resolve?.(name);
      value = resolved ?? "";
      if (resolved !== undefined) {
        this.memo[name] = resolved;
        trace.memoKeys.add(name);
      }
    }
    for (const f of filters) value = applyFilter(value, f);
    return value;
  }

  #pick(rule: string, unique: boolean, trace: ExpandTrace): string {
    const choices = this.grammar[rule] ?? [];
    if (choices.length === 0) return "";
    let indexes = choices.map((_, i) => i);
    if (this.options.excludeAi === true) {
      const human = indexes.filter((i) => choices[i]?.ai !== true);
      if (human.length > 0) indexes = human;
    }
    if (unique) {
      const used = this.#used.get(rule) ?? new Set<number>();
      const fresh = indexes.filter((i) => !used.has(i));
      if (fresh.length > 0) indexes = fresh;
      else used.clear();
      this.#used.set(rule, used);
    }
    const weight = (i: number) => Math.max(0, choices[i]?.weight ?? 0);
    const total = indexes.reduce((s, i) => s + weight(i), 0);
    let pick = indexes[indexes.length - 1] as number;
    if (total > 0) {
      let target = this.rng.int(0, Math.ceil(total * 1000) - 1) / 1000;
      for (const i of indexes) {
        target -= weight(i);
        if (target < 0) {
          pick = i;
          break;
        }
      }
    } else pick = indexes[this.rng.int(0, indexes.length - 1)] as number;
    if (unique) this.#used.get(rule)?.add(pick);
    const choice = choices[pick];
    if (choice?.ai === true) trace.ai = true;
    return choice?.value ?? "";
  }
}

/** Grammar from untrusted JSON: rules of {value, weight} choices only; bounded. */
export function validGrammar(g: unknown): g is Grammar {
  if (typeof g !== "object" || g === null || Array.isArray(g)) return false;
  const rules = Object.entries(g);
  if (rules.length === 0 || rules.length > 2000) return false;
  let total = 0;
  for (const [name, choices] of rules) {
    if (!/^[A-Za-z_][A-Za-z0-9_]{0,79}$/.test(name) || !Array.isArray(choices) || choices.length > 5000) return false;
    for (const c of choices as unknown[]) {
      const x = c as Partial<GrammarChoice>;
      if (typeof x !== "object" || x === null || typeof x.value !== "string" || x.value.length > 20000) return false;
      if (typeof x.weight !== "number" || !Number.isFinite(x.weight) || x.weight < 0 || x.weight > 1e6) return false;
      if (x.ai !== undefined && typeof x.ai !== "boolean") return false;
      total += x.value.length;
    }
  }
  return total <= 5_000_000;
}

/** Every rule name a template references (without @/$ and filters). */
export function referencedRules(template: string): string[] {
  return [...template.matchAll(EXPR)].map((m) => (m[1] ?? "").split(".")[0]?.replace(/^[@$]/, "") ?? "");
}

/** FNV-1a over UTF-16 code units, hex: identifies a choice's text without storing it. */
export function fnv1a(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}

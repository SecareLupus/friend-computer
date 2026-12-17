import { RngCursor } from "./rng.js";
import type { GameState } from "./state.js";
import type { Action, ContentEventBody } from "./types.js";

/**
 * Alpha Complex details (M3.6): a GM tool for colour on the spot. "What's on the vidscreen?",
 * "What is that vendbot selling?". The GM picks a table; one entry is drawn from the game RNG
 * and kept, like the oracle. The tables come from content in the action (core never imports
 * content). GM-only: never posted to players.
 */

export interface DetailTable {
  readonly id: string;
  readonly label: string;
  readonly entries: readonly string[];
}

export interface DetailEntry {
  readonly tableId: string;
  readonly label: string;
  readonly text: string;
}

const MAX_DETAILS = 10;

export function validDetailTable(t: unknown): t is DetailTable {
  const x = t as Partial<DetailTable> | null;
  return (
    typeof x === "object" &&
    x !== null &&
    typeof x.id === "string" &&
    x.id.length > 0 &&
    x.id.length <= 60 &&
    typeof x.label === "string" &&
    x.label.length > 0 &&
    x.label.length <= 80 &&
    Array.isArray(x.entries) &&
    x.entries.length > 0 &&
    x.entries.length <= 500 &&
    x.entries.every((e) => typeof e === "string" && e.length > 0 && e.length <= 500)
  );
}

export function applyDetailAction(state: GameState, action: Extract<Action, { type: "rollDetail" }>): { state: GameState; content: readonly ContentEventBody[] } | string {
  if (action.by.kind !== "gm") return "details are the GM's";
  if (!validDetailTable(action.table)) return "invalid detail table";
  const rng = new RngCursor(state.rng);
  const t = action.table;
  const entry: DetailEntry = { tableId: t.id, label: t.label, text: t.entries[rng.int(0, t.entries.length - 1)] ?? "" };
  return {
    state: { ...state, rng: rng.state, details: [...state.details, entry].slice(-MAX_DETAILS) },
    content: [{ type: "detailRolled", by: action.by, audience: { kind: "gm" }, entry }],
  };
}

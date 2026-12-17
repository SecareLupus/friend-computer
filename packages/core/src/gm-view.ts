import type { Area, Level } from "./assist.js";
import type { GameState } from "./state.js";
import type { Action } from "./types.js";

/**
 * What the console sends the GM's VTT client so the GM can run play from the VTT (M3.5):
 * the full state (the GM is omniscient, D24) and the feed as plain data. Only the GM's
 * client ever gets it; VTTs keep it in memory, never in synced documents.
 */

/** Things only the console can do: it fills in content tables, runs Quick start, keeps snoozes. */
export type ConsoleCommand =
  | { readonly name: "idea"; readonly id: string }
  | { readonly name: "snooze"; readonly id: string }
  | { readonly name: "dismiss"; readonly id: string }
  /** Done with a failed roll's consequence table (id: the roll id). */
  | { readonly name: "failureDone"; readonly id: string };

export const COMMAND_NAMES: ReadonlySet<string> = new Set(["idea", "snooze", "dismiss", "failureDone"]);

export interface FeedButton {
  readonly label: string;
  readonly primary?: boolean;
  /** An engine action, submitted as is (the host stamps the GM). */
  readonly action?: Action;
  readonly command?: ConsoleCommand;
}

export interface FeedItem {
  readonly id: string;
  readonly area: Area;
  readonly title?: string;
  readonly text: string;
  readonly buttons: readonly FeedButton[];
}

export interface FeedReport {
  readonly id: string;
  readonly area: Area;
  /** 0–100; the topline takes the most important ones from 50 up. */
  readonly importance: number;
  readonly text: string;
}

export interface FeedModel {
  /** Effective levels, and what Auto would give (the dial). */
  readonly levels: Readonly<Record<Area, Level>>;
  readonly auto: Readonly<Record<Area, Level>>;
  /** Prepared things used at a named GM action unless changed (D24). */
  readonly obligations: readonly FeedItem[];
  /** Ideas for areas at Lead, not snoozed or dismissed. */
  readonly ideas: readonly FeedItem[];
  /** Ideas for areas at Help: shown where that area is worked on. */
  readonly hints: readonly FeedItem[];
  readonly topline: readonly FeedReport[];
  /** Every report, most important first. */
  readonly reports: readonly FeedReport[];
}

/** A failed roll awaiting the GM's consequences (p28), with the table rows ready to apply. */
export interface FailureView {
  readonly rollId: number;
  readonly characterId: string;
  readonly action: string;
  readonly missing: number;
  readonly rows: readonly { readonly id: string; readonly label: string; readonly suggested: boolean; readonly action?: Action }[];
}

/** A declared item's effects (pp. 29, 37): Success effect if the roll succeeds, Treason effect if it fails. */
export interface ItemEffectView {
  readonly name: string;
  readonly success?: string;
  readonly treason?: string;
}

export interface GmView {
  readonly state: GameState;
  readonly feed: FeedModel;
  /** Rulings the console computes from its tables (M3.5 Phase B). */
  readonly failures: readonly FailureView[];
  /** Declared gear effects, by roll id. */
  readonly itemEffects: Readonly<Record<string, readonly ItemEffectView[]>>;
}

export function isConsoleCommand(v: unknown): v is ConsoleCommand {
  const c = v as Partial<ConsoleCommand> | null;
  return typeof c === "object" && c !== null && typeof c.name === "string" && COMMAND_NAMES.has(c.name) && typeof c.id === "string" && c.id.length <= 200;
}

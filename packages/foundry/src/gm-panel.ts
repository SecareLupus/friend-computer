import { AREA_LABELS, AREAS, LEVEL_LABELS, LEVELS, type Action, type Area, type FeedButton, type FeedItem, type GmView } from "@friend-computer/core";
import { escapeHtml } from "./render.js";
import { rollsHtml, rulingsHtml } from "./gm-play.js";
import { beatsHtml, eventsHtml, mapHtml, teamHtml } from "./gm-world.js";

/**
 * The GM's panel in Foundry (M3.5): play from inside Foundry while the console prepares.
 * Pure: HTML plus the buttons it contains, numbered; the tab looks a clicked button up by
 * number and submits its action or sends its console command.
 */

export const GM_TABS = ["feed", "rolls", "rulings", "events", "beats", "team", "map"] as const;
export type GmTab = (typeof GM_TABS)[number];
export const GM_TAB_LABELS: Record<GmTab, string> = { feed: "Feed", rolls: "Rolls", rulings: "Rulings", events: "Events", beats: "Beats", team: "Team", map: "Map" };

/** Reads the fields around a clicked button (its `data-form` block). */
export interface FieldReader {
  value(name: string): string;
  checked(name: string): boolean;
  /** Values of the checked boxes with this name. */
  all(name: string): string[];
}

/** A panel button: a feed button, or one whose action is built from the fields beside it. */
export interface PanelButton extends FeedButton {
  readonly fill?: (read: FieldReader) => Action | undefined;
  /** Done in the panel itself (no engine action), e.g. filling in a suggestion. */
  readonly local?: (root: HTMLElement) => void;
}

export interface GmPanel {
  readonly html: string;
  readonly buttons: readonly PanelButton[];
  /** Count shown on the sidebar tab: obligations waiting. */
  readonly badge: number;
}

export class Buttons {
  readonly list: PanelButton[] = [];
  html(b: PanelButton, extra = ""): string {
    this.list.push(b);
    const cls = b.primary === true ? ' class="fc-primary"' : "";
    return `<button type="button" data-action="fcGm" data-button="${String(this.list.length - 1)}"${cls}${extra}>${escapeHtml(b.label)}</button>`;
  }
}

/** Tab names with something waiting, so the GM knows where to look. */
function waiting(view: GmView): Partial<Record<GmTab, number>> {
  const s = view.state;
  const rolls = s.rolls.filter((r) => r.phase !== "resolved" && r.phase !== "cancelled").length + s.accusations.length + s.powerUses.length + s.favours.length;
  const events = (s.events.drawn ? 1 : 0) + s.events.queued.filter((q) => q.trigger?.kind !== "computer_attention").length;
  return { feed: view.feed.obligations.length, rolls, rulings: view.failures.length, events };
}

function item(b: Buttons, i: FeedItem, kind: string): string {
  const title = i.title !== undefined ? `<strong>${escapeHtml(i.title)}</strong> ` : "";
  return `<li class="fc-${kind}" data-item="${escapeHtml(i.id)}" data-area="${i.area}"><div>${title}${escapeHtml(i.text)}</div><div class="fc-actions">${i.buttons.map((x) => b.html(x)).join("")}</div></li>`;
}

function feedHtml(b: Buttons, view: GmView): string {
  const f = view.feed;
  const assist = view.state.assist;
  const dialRows = AREAS.map((area: Area) => {
    const opts = [["", `Auto (${LEVEL_LABELS[f.auto[area]]})`] as const, ...LEVELS.map((l) => [l, LEVEL_LABELS[l]] as const)]
      .map(([v, label]) => `<option value="${v}"${(assist.pins[area] ?? "") === v ? " selected" : ""}>${escapeHtml(label)}</option>`)
      .join("");
    return `<tr><td>${AREA_LABELS[area]}</td><td class="fc-level fc-${f.levels[area]}">${LEVEL_LABELS[f.levels[area]]}</td><td><select data-pin="${area}" aria-label="${AREA_LABELS[area]} assist">${opts}</select></td></tr>`;
  }).join("");
  const summary = AREAS.map((a) => `${AREA_LABELS[a]} ${LEVEL_LABELS[f.levels[a]]}`).join(" · ");
  const list = (items: readonly FeedItem[], kind: string, empty: string) => (items.length > 0 ? `<ul class="fc-feed-list">${items.map((i) => item(b, i, kind)).join("")}</ul>` : `<p class="fc-muted">${empty}</p>`);
  const byArea = AREAS.map((a) => {
    const mine = f.reports.filter((r) => r.area === a);
    return mine.length > 0 ? `<div><strong>${AREA_LABELS[a]}</strong><ul>${mine.map((r) => `<li data-report="${escapeHtml(r.id)}">${escapeHtml(r.text)}</li>`).join("")}</ul></div>` : "";
  }).join("");
  return [
    f.topline.length > 0 ? `<ul class="fc-topline">${f.topline.map((r) => `<li data-report="${escapeHtml(r.id)}">${escapeHtml(r.text)}</li>`).join("")}</ul>` : `<p class="fc-muted">Nothing urgent.</p>`,
    `<h3>Obligations (${String(f.obligations.length)})</h3>`,
    list(f.obligations, "obligation", "Nothing prepared is waiting for you."),
    `<h3>Ideas (${String(f.ideas.length)})</h3>`,
    list(f.ideas, "idea", "No ideas right now."),
    f.hints.length > 0 ? `<details class="fc-hints"><summary>Suggestions for areas at Help (${String(f.hints.length)})</summary>${list(f.hints, "idea", "")}</details>` : "",
    `<details class="fc-reports"><summary>All reports (${String(f.reports.length)})</summary>${byArea}</details>`,
    `<details class="fc-dial"><summary>Assist: ${escapeHtml(summary)}</summary><table>${dialRows}</table></details>`,
  ].join("");
}

/** The whole panel for one tab. Without a view (console closed or not yet connected) it says so. */
export function gmPanel(view: GmView | undefined, connected: boolean, tab: GmTab = "feed"): GmPanel {
  if (!connected || !view) {
    return {
      html: `<div class="fc-gm-panel"><p class="fc-muted">${connected ? "Waiting for Friend Computer…" : "The Friend Computer console is closed."}</p><button type="button" data-action="fcOpenConsole" class="fc-primary">Open the console</button></div>`,
      buttons: [],
      badge: 0,
    };
  }
  const b = new Buttons();
  const counts = waiting(view);
  const label = (t: GmTab) => `${GM_TAB_LABELS[t]}${(counts[t] ?? 0) > 0 ? ` (${String(counts[t])})` : ""}`;
  const nav = `<nav class="fc-gm-tabs">${GM_TABS.map((t) => `<button type="button" data-action="fcGmTab" data-tab="${t}"${t === tab ? ' class="fc-active"' : ""}>${label(t)}</button>`).join("")}<button type="button" data-action="fcOpenConsole" title="Preparation: editors and generators">Console</button></nav>`;
  const render: Record<GmTab, (b: Buttons, v: GmView) => string> = { feed: feedHtml, rolls: rollsHtml, rulings: rulingsHtml, events: eventsHtml, beats: beatsHtml, team: teamHtml, map: mapHtml };
  const body = render[tab](b, view);
  return { html: `<div class="fc-gm-panel">${nav}<section data-gm-tab="${tab}">${body}</section></div>`, buttons: b.list, badge: view.feed.obligations.length };
}

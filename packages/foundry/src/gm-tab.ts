import type { Action, Area, ConsoleCommand, GmView, Level } from "@friend-computer/core";
import { SYSTEM_ID } from "./constants.js";
import { gmPanel, type FieldReader, type GmTab } from "./gm-panel.js";

/**
 * The GM's sidebar tab in Foundry (M3.5). Its view lives in this client's memory only:
 * never in documents, settings or flags, which sync to every client (the feed is full of
 * secrets). Players never get a view and never see the tab.
 */

export const GM_TAB_ID = "friendComputer";

let view: GmView | undefined;
let connected = false;
let tab: GmTab = "feed";
let tabApp: ApplicationV2Instance | undefined;

export interface GmTabHooks {
  readonly submit: (action: Action) => Promise<void>;
  readonly command: (command: ConsoleCommand) => void;
  readonly openConsole: () => void;
}

/** Reads the named fields inside a button's block. */
export function fieldReader(root: HTMLElement): FieldReader {
  const field = (name: string) => root.querySelector<HTMLInputElement | HTMLSelectElement>(`[name="${name}"]`);
  return {
    value: (name) => field(name)?.value ?? "",
    checked: (name) => (field(name) as HTMLInputElement | null)?.checked ?? false,
    all: (name) => [...root.querySelectorAll<HTMLInputElement>(`input[name="${name}"]:checked`)].map((x) => x.value),
  };
}

export function receiveGmView(next: GmView): void {
  view = next;
  refresh();
}

export function setGmConnected(value: boolean): void {
  connected = value;
  if (!value) view = undefined;
  refresh();
}

/** For tests and e2e: what the tab currently holds. */
export const currentGmView = (): GmView | undefined => view;

function refresh(): void {
  if (!game.user?.isGM) return;
  const panel = gmPanel(view, connected, tab);
  // The obligation count on the sidebar button.
  const pip = document.querySelector<HTMLElement>(`#sidebar-tabs [data-tab="${GM_TAB_ID}"] ~ .notification-pip`);
  if (pip) {
    pip.classList.toggle("active", panel.badge > 0);
    pip.dataset.count = panel.badge > 0 ? String(panel.badge) : "";
  }
  if (tabApp?.rendered) void tabApp.render();
}

/** Register the tab: a GM-only sidebar entry next to the others, before Settings. */
export function registerGmTab(hooks: GmTabHooks): void {
  const { AbstractSidebarTab, Sidebar } = foundry.applications.sidebar;
  let buttons: ReturnType<typeof gmPanel>["buttons"] = [];

  class GmSidebarTab extends AbstractSidebarTab {
    static override tabName = GM_TAB_ID;
    static override DEFAULT_OPTIONS = {
      classes: [SYSTEM_ID, "fc-gm"],
      window: { title: "Friend Computer" },
      actions: {
        fcGm(_event: Event, target: HTMLElement) {
          const b = buttons[Number(target.dataset.button)];
          if (!b) return;
          const root = target.closest<HTMLElement>("[data-form]") ?? target.closest<HTMLElement>("li") ?? target;
          if (b.local) return b.local(root);
          if (b.fill) {
            const action = b.fill(fieldReader(root));
            if (action) void hooks.submit(action);
            return;
          }
          if (b.action) void hooks.submit(b.action);
          else if (b.command) hooks.command(b.command);
        },
        fcGmTab(_event: Event, target: HTMLElement) {
          tab = (target.dataset.tab ?? "feed") as GmTab;
          refresh();
        },
        fcOpenConsole() {
          hooks.openConsole();
        },
      },
    };

    override _canRender(options: object): boolean | undefined {
      if (!game.user.isGM) return false;
      return super._canRender(options);
    }

    override _renderHTML(): Promise<string> {
      const panel = gmPanel(view, connected, tab);
      buttons = panel.buttons;
      return Promise.resolve(panel.html);
    }

    override _replaceHTML(result: unknown, content: HTMLElement): void {
      // Keep open <details> and what was typed across live re-renders (other people's
      // actions redraw the panel mid-typing).
      const norm = (t: string | null | undefined) => (t ?? "").replace(/\(\d+\)|:.*$/g, "");
      const open = [...content.querySelectorAll("details[open] > summary")].map((el) => norm(el.textContent));
      type Field = HTMLInputElement | HTMLSelectElement;
      const key = (el: Field) => `${el.closest<HTMLElement>("[data-form]")?.dataset.form ?? ""}|${el.name}|${el.type === "checkbox" ? el.value : ""}`;
      const typed = new Map<string, string | boolean>();
      for (const el of content.querySelectorAll<Field>("[data-form] input, [data-form] select")) typed.set(key(el), el instanceof HTMLInputElement && el.type === "checkbox" ? el.checked : el.value);
      content.innerHTML = String(result); // gmPanel escapes all dynamic text
      for (const d of content.querySelectorAll("details")) if (open.includes(norm(d.querySelector("summary")?.textContent))) d.open = true;
      for (const el of content.querySelectorAll<Field>("[data-form] input, [data-form] select")) {
        const v = typed.get(key(el));
        if (typeof v === "boolean" && el instanceof HTMLInputElement) el.checked = v;
        else if (typeof v === "string" && (el instanceof HTMLInputElement || [...el.options].some((o) => o.value === v))) el.value = v;
      }
      for (const sel of content.querySelectorAll<HTMLSelectElement>("select[data-pin]")) {
        sel.addEventListener("change", () => void hooks.submit({ type: "setAssist", by: { kind: "gm" }, area: sel.dataset.pin as Area, pin: sel.value === "" ? null : (sel.value as Level) }));
      }
    }
  }

  // Before Settings, so it sits with the game's own tabs.
  const entries = Object.entries(Sidebar.TABS);
  const at = entries.findIndex(([k]) => k === "settings");
  entries.splice(at < 0 ? entries.length : at, 0, [GM_TAB_ID, { tooltip: "Friend Computer (GM)", icon: "fa-solid fa-robot", gmOnly: true }]);
  Sidebar.TABS = Object.fromEntries(entries);
  CONFIG.ui[GM_TAB_ID] = GmSidebarTab;
  Hooks.once("ready", () => {
    tabApp = ui[GM_TAB_ID] as ApplicationV2Instance | undefined;
    refresh();
  });
}

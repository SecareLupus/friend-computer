import type { Skill, Stat } from "@friend-computer/core";
import { SYSTEM_ID } from "./constants.js";
import { panelHtml, promptsFor } from "./prompts.js";
import type { UnstampedAction } from "./submit.js";
import { currentView } from "./views.js";

/**
 * The player's roll panel: accept or argue a roll, add gear, spend Moxie (D17, D20).
 * Plain ApplicationV2 (no template): HTML comes from the pure `panelHtml`.
 */
export function createRollPanel(submit: (action: UnstampedAction) => Promise<void>): ApplicationV2Instance {
  const { ApplicationV2 } = foundry.applications.api;

  const rollId = (target: HTMLElement) => Number(target.dataset.roll);
  const section = (target: HTMLElement) => target.closest<HTMLElement>(".fc-prompt");
  const value = (root: HTMLElement | null, name: string) =>
    root?.querySelector<HTMLInputElement | HTMLSelectElement>(`[name="${name}"]`)?.value ?? "";

  class RollPanel extends ApplicationV2 {
    static DEFAULT_OPTIONS = {
      id: `${SYSTEM_ID}-roll-panel`,
      classes: [SYSTEM_ID, "fc-roll-panel"],
      window: { title: "Friend Computer — your rolls", resizable: true },
      position: { width: 420, height: "auto" },
      actions: {
        fcAccept(_event: Event, target: HTMLElement) {
          void submit({ type: "acceptRoll", rollId: rollId(target) });
        },
        fcCounter(_event: Event, target: HTMLElement) {
          const root = section(target);
          void submit({
            type: "counterRoll",
            rollId: rollId(target),
            stat: value(root, "stat") as Stat,
            skill: value(root, "skill") as Skill,
            secret: root?.querySelector<HTMLInputElement>('[name="secret"]')?.checked ?? false,
            reason: value(root, "reason"),
          });
        },
        fcRoll(_event: Event, target: HTMLElement) {
          const root = section(target);
          const gearIds = [...(root?.querySelectorAll<HTMLInputElement>('[name="gear"]:checked') ?? [])].map((i) => i.value);
          void submit({ type: "declareGear", rollId: rollId(target), gearIds });
        },
        fcMoxie(_event: Event, target: HTMLElement) {
          const root = section(target);
          void submit({
            type: "spendMoxie",
            rollId: rollId(target),
            characterId: root?.dataset.character ?? "",
            count: Number(value(root, "count")),
            direction: target.dataset.direction === "hinder" ? "hinder" : "help",
          });
        },
        fcPass(_event: Event, target: HTMLElement) {
          void submit({ type: "passMoxie", rollId: rollId(target), characterId: section(target)?.dataset.character ?? "" });
        },
      },
    };

    override _renderHTML(): Promise<string> {
      const view = currentView();
      return Promise.resolve(view ? panelHtml(view, promptsFor(view)) : "<p>Waiting for Friend Computer…</p>");
    }

    override _replaceHTML(result: unknown, content: HTMLElement): void {
      content.innerHTML = String(result); // panelHtml escapes all dynamic text
    }
  }

  return new RollPanel();
}

/** Show the panel when something needs this player; refresh it if it is open. */
export function refreshPanel(panel: ApplicationV2Instance): void {
  const view = currentView();
  if (!view || game.user.isGM) return;
  const needsMe = promptsFor(view).some((p) => p.kind !== "wait");
  if (needsMe || panel.rendered) {
    void panel.render(true).then(() => {
      if (needsMe) panel.bringToFront();
    });
  }
}

import type { Skill, Stat } from "@friend-computer/core";
import { SYSTEM_ID } from "./constants.js";
import { extrasHtml, needsPlayer, panelHtml, promptsFor } from "./prompts.js";
import type { UnstampedAction } from "./submit.js";
import { currentView, privateFeed } from "./views.js";

/**
 * The player's roll panel: accept or argue a roll, add gear, spend Moxie (D17, D20).
 * Plain ApplicationV2 (no template): HTML comes from the pure `panelHtml`.
 */
export function createRollPanel(submit: (action: UnstampedAction) => Promise<void>): ApplicationV2Instance {
  const { ApplicationV2 } = foundry.applications.api;

  const rollId = (target: HTMLElement) => Number(target.dataset.roll);
  const section = (target: HTMLElement) => target.closest<HTMLElement>(".fc-prompt, .fc-form");
  const favourId = (target: HTMLElement) => Number(target.dataset.favour);
  const value = (root: HTMLElement | null, name: string) =>
    root?.querySelector<HTMLInputElement | HTMLSelectElement>(`[name="${name}"]`)?.value ?? "";

  class RollPanel extends ApplicationV2 {
    static DEFAULT_OPTIONS = {
      id: `${SYSTEM_ID}-roll-panel`,
      classes: [SYSTEM_ID, "fc-roll-panel"],
      window: { title: "Friend Computer", resizable: true },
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
        fcBump(_event: Event, target: HTMLElement) {
          const input = target.previousElementSibling as HTMLInputElement | null;
          void submit({ type: "setBump", combatantId: target.dataset.combatant ?? "", bump: Number(input?.value ?? 0) });
        },
        fcAccuse(_event: Event, target: HTMLElement) {
          const root = section(target);
          const evidence = value(root, "evidence").trim();
          void submit({
            type: "accuse",
            accuserId: value(root, "me"),
            accusedId: value(root, "accused"),
            charge: value(root, "charge"),
            ...(evidence !== "" && { evidence }),
            private: root?.querySelector<HTMLInputElement>('[name="private"]')?.checked ?? false,
          });
        },
        fcPower(_event: Event, target: HTMLElement) {
          const root = section(target);
          void submit({ type: "usePower", characterId: value(root, "me"), target: value(root, "target"), moxie: Number(value(root, "moxie")), cover: value(root, "cover") });
        },
        fcFavour(_event: Event, target: HTMLElement) {
          const root = section(target);
          void submit({ type: "requestFavour", characterId: value(root, "me"), source: value(root, "source") === "secretSociety" ? "secretSociety" : "serviceGroup", request: value(root, "request") });
        },
        fcFavourAccept(_event: Event, target: HTMLElement) {
          void submit({ type: "acceptFavour", favourId: favourId(target) });
        },
        fcFavourDecline(_event: Event, target: HTMLElement) {
          void submit({ type: "declineFavour", favourId: favourId(target) });
        },
      },
    };

    override _renderHTML(): Promise<string> {
      const view = currentView();
      return Promise.resolve(view ? panelHtml(view, promptsFor(view)) + extrasHtml(view, privateFeed()) : "<p>Waiting for Friend Computer…</p>");
    }

    override _replaceHTML(result: unknown, content: HTMLElement): void {
      // Keep open <details> forms (and what was typed) across live re-renders.
      const open = [...content.querySelectorAll("details[open] > summary")].map((el) => el.textContent);
      // Form fields keyed by their form's summary + field name, so new sections don't shift them.
      type Field = HTMLInputElement | HTMLSelectElement;
      const key = (el: Field) => `${el.closest("details")?.querySelector("summary")?.textContent ?? ""}|${el.name}`;
      const typed = new Map<string, string | boolean>();
      for (const el of content.querySelectorAll<Field>(".fc-form input, .fc-form select")) {
        typed.set(key(el), el instanceof HTMLInputElement && el.type === "checkbox" ? el.checked : el.value);
      }
      content.innerHTML = String(result); // panelHtml/extrasHtml escape all dynamic text
      for (const d of content.querySelectorAll("details")) if (open.includes(d.querySelector("summary")?.textContent ?? "")) d.open = true;
      for (const el of content.querySelectorAll<Field>(".fc-form input:not([type=hidden]), .fc-form select")) {
        const v = typed.get(key(el));
        if (typeof v === "boolean" && el instanceof HTMLInputElement) el.checked = v;
        else if (typeof v === "string" && (el instanceof HTMLInputElement || [...el.options].some((o) => o.value === v))) el.value = v;
      }
    }
  }

  return new RollPanel();
}

/** Show the panel when something needs this player; refresh it if it is open. */
export function refreshPanel(panel: ApplicationV2Instance): void {
  const view = currentView();
  if (!view || game.user.isGM) return;
  const needsMe = needsPlayer(view);
  if (needsMe || panel.rendered) {
    void panel.render(true).then(() => {
      if (needsMe) panel.bringToFront();
    });
  }
}

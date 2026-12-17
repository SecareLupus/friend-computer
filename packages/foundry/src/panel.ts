import type { Skill, Stat } from "@friend-computer/core";
import { SYSTEM_ID } from "./constants.js";
import { creationHtml, extrasHtml, needsPlayer, panelHtml, promptsFor } from "./prompts.js";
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
        fcVote(_event: Event, target: HTMLElement) {
          void submit({ type: "castVote", characterId: value(section(target), "vote") });
        },
        fcUpgrade(_event: Event, target: HTMLElement) {
          const root = section(target);
          const [kind, which] = value(root, "buy").split(":");
          void submit({
            type: "spendUpgrade",
            characterId: root?.dataset.character ?? "",
            buy: kind === "stat" ? { kind: "stat", stat: which as Stat } : kind === "skill" ? { kind: "skill", skill: which as Skill } : { kind: "clone" },
          });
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
          const typed = value(root, "request").trim();
          const picked = root?.querySelector<HTMLSelectElement>('select[name="menu"]')?.selectedOptions[0];
          // A typed request wins; otherwise the menu pick, with its usual price for the GM.
          if (typed === "" && picked && picked.value !== "") {
            const d = picked.dataset;
            void submit({ type: "requestFavour", characterId: d.character ?? value(root, "me"), source: d.source === "secretSociety" ? "secretSociety" : "serviceGroup", request: picked.value, typicalCost: Number(d.cost) });
            return;
          }
          void submit({ type: "requestFavour", characterId: value(root, "me"), source: value(root, "source") === "secretSociety" ? "secretSociety" : "serviceGroup", request: typed });
        },
        fcCreationDetails(_event: Event, target: HTMLElement) {
          const root = section(target);
          const pick = (name: string) => {
            const v = value(root, name);
            return v === "" ? {} : { [name]: v };
          };
          void submit({
            type: "setCreationDetails",
            playerId: game.user.id,
            name: value(root, "cname"),
            violenceButton: value(root, "violenceButton"),
            treasonButton: value(root, "treasonButton"),
            ...pick("serviceGroupId"),
            ...pick("societyId"),
            ...pick("powerId"),
          });
        },
        fcDraft(_event: Event, target: HTMLElement) {
          const root = target.closest<HTMLElement>(".fc-draft");
          void submit({ type: "draftSkill", skill: value(root, "draftSkill") as Skill });
        },
        fcFreeSkills(_event: Event, target: HTMLElement) {
          const root = section(target);
          const ratings: Partial<Record<Skill, number>> = {};
          for (const v of [5, 4, 3, 2, 1, -1, -2, -3, -4, -5]) {
            const skill = value(root, `free${String(v)}`);
            if (skill !== "") ratings[skill as Skill] = v;
          }
          void submit({ type: "setFreeSkills", playerId: game.user.id, ratings });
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
      const userName = (id: string) => game.users.get(id)?.name ?? "Unknown citizen";
      return Promise.resolve(
        view ? creationHtml(view, userName) + panelHtml(view, promptsFor(view)) + extrasHtml(view, privateFeed()) : "<p>Waiting for Friend Computer…</p>",
      );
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
      // Keep focus and the caret too: other players' actions re-render the panel mid-typing.
      const active = document.activeElement;
      const focused = active instanceof HTMLInputElement || active instanceof HTMLSelectElement ? (content.contains(active) ? key(active) : undefined) : undefined;
      const caret = active instanceof HTMLInputElement && active.type === "text" ? ([active.selectionStart, active.selectionEnd] as const) : undefined;
      content.innerHTML = String(result); // panelHtml/extrasHtml escape all dynamic text
      for (const d of content.querySelectorAll("details")) if (open.includes(d.querySelector("summary")?.textContent ?? "")) d.open = true;
      for (const el of content.querySelectorAll<Field>(".fc-form input:not([type=hidden]), .fc-form select")) {
        const v = typed.get(key(el));
        if (typeof v === "boolean" && el instanceof HTMLInputElement) el.checked = v;
        else if (typeof v === "string" && (el instanceof HTMLInputElement || [...el.options].some((o) => o.value === v))) el.value = v;
        if (focused !== undefined && key(el) === focused) {
          el.focus();
          if (caret && el instanceof HTMLInputElement) el.setSelectionRange(caret[0], caret[1]);
        }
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

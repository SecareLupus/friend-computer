import type { RequestedAudience } from "@friend-computer/core";
import { SYSTEM_ID } from "./constants.js";
import type { UnstampedAction } from "./submit.js";

export interface SheetHooks {
  readonly submit: (action: UnstampedAction) => Promise<void>;
  readonly openConsole: () => void;
}

/** Troubleshooter sheet: shows mirrored state and sends roll and note actions. */
export function createTroubleshooterSheet(hooks: SheetHooks): ActorSheetV2Class {
  const { HandlebarsApplicationMixin } = foundry.applications.api;
  const { ActorSheetV2 } = foundry.applications.sheets;

  function field(root: HTMLElement, name: string): string {
    const el = root.querySelector<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(`[name="${name}"]`);
    return el?.value.trim() ?? "";
  }

  return class TroubleshooterSheet extends HandlebarsApplicationMixin(ActorSheetV2) {
    static DEFAULT_OPTIONS = {
      classes: [SYSTEM_ID, "troubleshooter"],
      position: { width: 420, height: "auto" },
      form: { submitOnChange: false, closeOnSubmit: false },
      actions: {
        roll(this: TroubleshooterSheet) {
          const root = this.element;
          const audienceKind = field(root, "fc-audience");
          const audience: RequestedAudience =
            audienceKind === "gm" || audienceKind === "actor-only" ? { kind: audienceKind } : { kind: "all" };
          const label = field(root, "fc-label");
          const treasonStars = Number(this.document.system.treasonStars ?? 0);
          void hooks.submit({
            type: "rollNode",
            node: Number(field(root, "fc-node")),
            treasonStars,
            audience,
            actorId: this.document.id,
            ...(label !== "" && { label }),
          });
        },
        note(this: TroubleshooterSheet) {
          const root = this.element;
          const to = [...root.querySelectorAll<HTMLInputElement>('[name="fc-to"]:checked')].map((el) => el.value);
          void hooks.submit({ type: "sendNote", to, text: field(root, "fc-text") });
          const text = root.querySelector<HTMLTextAreaElement>('[name="fc-text"]');
          if (text) text.value = "";
        },
        openConsole() {
          hooks.openConsole();
        },
      },
    };

    static PARTS = {
      sheet: { template: `systems/${SYSTEM_ID}/templates/troubleshooter-sheet.hbs` },
    };

    override async _prepareContext(options: object): Promise<Record<string, unknown>> {
      const context = await super._prepareContext(options);
      const recipients = [...game.users]
        .filter((u) => !u.isGM && u.id !== game.user.id)
        .map((u) => ({ id: u.id, name: u.name }));
      return { ...context, actor: this.document, system: this.document.system, isGM: game.user.isGM, recipients };
    }
  };
}

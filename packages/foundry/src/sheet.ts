import {
  CLEARANCE_LETTERS,
  flagName,
  fullName,
  SKILL_LABELS,
  SKILLS_BY_STAT,
  STAT_LABELS,
  STATS,
  WOUNDS,
  woundPenalty,
  type PublicCharacter,
} from "@friend-computer/core";
import { SYSTEM_ID } from "./constants.js";
import type { UnstampedAction } from "./submit.js";
import { currentView } from "./views.js";

export interface SheetHooks {
  readonly submit: (action: UnstampedAction) => Promise<void>;
  readonly openConsole: () => void;
  readonly openPanel: () => void;
}

/** Sheet data from a mirrored actor. Pure; exported for tests. */
export function sheetContext(json: string | undefined, secret: unknown): Record<string, unknown> | undefined {
  if (!json) return undefined;
  let c: PublicCharacter;
  try {
    c = JSON.parse(json) as PublicCharacter;
  } catch {
    return undefined;
  }
  return {
    c,
    fullName: fullName(c),
    clearanceLetter: CLEARANCE_LETTERS[c.clearance] || "—",
    flag: flagName(c.treasonStars),
    woundPenalty: woundPenalty(c.wounds),
    deadDead: c.wounds.dead && c.clonesRemaining === 0,
    wounds: WOUNDS.map((w) => ({ name: w, checked: c.wounds[w] })),
    stats: STATS.map((s) => ({
      label: STAT_LABELS[s],
      value: c.stats[s],
      skills: SKILLS_BY_STAT[s].map((k) => ({ label: SKILL_LABELS[k], value: c.skills[k] })),
    })),
    secret,
  };
}

/** Troubleshooter sheet: the public mirror, the owner's secret side, and a note form. Read-only (D9). */
export function createTroubleshooterSheet(hooks: SheetHooks): ActorSheetV2Class {
  const { HandlebarsApplicationMixin } = foundry.applications.api;
  const { ActorSheetV2 } = foundry.applications.sheets;

  return class TroubleshooterSheet extends HandlebarsApplicationMixin(ActorSheetV2) {
    static DEFAULT_OPTIONS = {
      classes: [SYSTEM_ID, "troubleshooter"],
      position: { width: 520, height: "auto" },
      form: { submitOnChange: false, closeOnSubmit: false },
      actions: {
        note(this: TroubleshooterSheet) {
          const root = this.element;
          const to = [...root.querySelectorAll<HTMLInputElement>('[name="fc-to"]:checked')].map((el) => el.value);
          const text = root.querySelector<HTMLTextAreaElement>('[name="fc-text"]');
          void hooks.submit({ type: "sendNote", to, text: text?.value.trim() ?? "" });
          if (text) text.value = "";
        },
        openConsole() {
          hooks.openConsole();
        },
        openPanel() {
          hooks.openPanel();
        },
      },
    };

    static PARTS = {
      sheet: { template: `systems/${SYSTEM_ID}/templates/troubleshooter-sheet.hbs` },
    };

    override async _prepareContext(options: object): Promise<Record<string, unknown>> {
      const context = await super._prepareContext(options);
      const id = this.document.system.characterId ?? "";
      const secret = id !== "" ? currentView()?.secrets[id] : undefined;
      const recipients = [...game.users].filter((u) => !u.isGM && u.id !== game.user.id).map((u) => ({ id: u.id, name: u.name }));
      return {
        ...context,
        actor: this.document,
        sheet: sheetContext(this.document.system.json, secret),
        isGM: game.user.isGM,
        isOwner: this.document.isOwner,
        recipients,
      };
    }
  };
}

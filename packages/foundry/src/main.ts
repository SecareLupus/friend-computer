import type { BridgeUser, GameEvent } from "@friend-computer/core";
import { GmBridge } from "./bridge.js";
import { DEFAULT_GM_APP_URL, SUBMIT_QUERY, SYSTEM_ID } from "./constants.js";
import { createTroubleshooterModel } from "./data-model.js";
import { chatDataFor } from "./render.js";
import { createTroubleshooterSheet } from "./sheet.js";
import { handleSubmitQuery, submitAction, type UnstampedAction } from "./submit.js";

/**
 * Friend Computer for Foundry VTT: an input/output device for the GM app (D9).
 * No rules run here.
 */

const t = (key: string) => game.i18n.localize(`FRIEND_COMPUTER.${key}`);

function users(): BridgeUser[] {
  return [...game.users].map((u) => ({ id: u.id, name: u.name, isGM: u.isGM, active: u.active }));
}

async function deliver(events: readonly GameEvent[]): Promise<void> {
  const known = users();
  for (const event of events) {
    const data = chatDataFor(event, known, SYSTEM_ID);
    if (data) await ChatMessage.create(data);
  }
}

let bridge: GmBridge;

function openConsole(): void {
  if (!game.user.isGM) return;
  bridge.open(String(game.settings.get(SYSTEM_ID, "gmAppUrl")));
}

async function submit(action: UnstampedAction): Promise<void> {
  const result = await submitAction(action, bridge, t("Offline"));
  if (!result.ok) ui.notifications.warn(result.error);
}

Hooks.once("init", () => {
  bridge = new GmBridge({
    onDeliver: deliver,
    users,
    offlineMessage: () => t("Offline"),
    onStatus: (connected) => {
      if (connected) ui.notifications.info("Friend Computer is online.");
      else ui.notifications.warn(t("Offline"));
    },
  });

  game.settings.register(SYSTEM_ID, "gmAppUrl", {
    name: "FRIEND_COMPUTER.GmAppUrl",
    hint: "FRIEND_COMPUTER.GmAppUrlHint",
    scope: "client",
    config: true,
    type: String,
    default: DEFAULT_GM_APP_URL,
  });

  game.keybindings.register(SYSTEM_ID, "openConsole", {
    name: "FRIEND_COMPUTER.OpenConsole",
    editable: [{ key: "KeyF", modifiers: ["Control", "Shift"] }],
    restricted: true,
    onDown: () => {
      openConsole();
      return true;
    },
  });

  CONFIG.Actor.dataModels.troubleshooter = createTroubleshooterModel();
  CONFIG.queries[SUBMIT_QUERY] = handleSubmitQuery(bridge, () => t("Offline"));

  foundry.documents.collections.Actors.registerSheet(SYSTEM_ID, createTroubleshooterSheet({ submit, openConsole }), {
    types: ["troubleshooter"],
    makeDefault: true,
    label: "Troubleshooter",
  });
});

// Keep the GM app's user list current.
Hooks.on("userConnected", () => bridge.sendUsers());

// D6: the GM's copy of a player-to-player note is labelled OOC.
Hooks.on("renderChatMessageHTML", (message: FoundryChatMessage, html: HTMLElement) => {
  if (!game.user.isGM || message.getFlag(SYSTEM_ID, "ooc") !== true) return;
  if (message.whisper.includes(game.user.id)) return;
  const badge = document.createElement("div");
  badge.className = "fc-ooc";
  badge.textContent = t("OOC");
  html.querySelector(".message-content")?.prepend(badge);
});

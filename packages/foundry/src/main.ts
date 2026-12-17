import { fullName, type BridgeUser, type GameEvent } from "@friend-computer/core";
import { GmBridge } from "./bridge.js";
import { DEFAULT_GM_APP_URL, SUBMIT_QUERY, SYSTEM_ID } from "./constants.js";
import { createTroubleshooterModel } from "./data-model.js";
import { createRollPanel, refreshPanel } from "./panel.js";
import { receiveGmView, registerGmTab, setGmConnected } from "./gm-tab.js";
import { chatDataFor, privateLine } from "./render.js";
import { createTroubleshooterSheet } from "./sheet.js";
import { handleSubmitQuery, submitAction, type UnstampedAction } from "./submit.js";
import {
  currentView,
  handlePrivate,
  handleRequestView,
  handleView,
  PRIVATE_QUERY,
  onViewChange,
  receiveMirror,
  REQUEST_VIEW_QUERY,
  requestView,
  sendPrivate,
  VIEW_QUERY,
} from "./views.js";

/**
 * Friend Computer for Foundry VTT: an input/output device for the GM app (D9).
 * No rules run here.
 */

const t = (key: string) => game.i18n.localize(`FRIEND_COMPUTER.${key}`);

function users(): BridgeUser[] {
  return [...game.users].map((u) => ({ id: u.id, name: u.name, isGM: u.isGM, active: u.active }));
}

function characterName(id: string): string {
  const c = currentView()?.characters.find((x) => x.id === id);
  return c ? fullName(c) : "A Troubleshooter";
}

/** Public events go to chat; restricted ones only to their recipients (GM sees all in the console). */
async function deliver(events: readonly GameEvent[]): Promise<void> {
  const known = users();
  const userName = (id: string) => known.find((u) => u.id === id)?.name ?? "Unknown citizen";
  for (const event of events) {
    const data = chatDataFor(event, known, SYSTEM_ID, characterName);
    if (data) await ChatMessage.create(data);
    const line = privateLine(event, characterName, userName);
    if (line !== undefined && event.audience.kind === "players") await sendPrivate(event.audience.playerIds, line);
  }
}

let bridge: GmBridge;
let panel: ApplicationV2Instance | undefined;

function openConsole(): void {
  if (!game.user.isGM) return;
  bridge.open(String(game.settings.get(SYSTEM_ID, "gmAppUrl")));
}

async function submit(action: UnstampedAction): Promise<void> {
  const result = await submitAction(action, bridge, t("Offline"));
  if (!result.ok) ui.notifications.warn(result.error);
}

function openPanel(): void {
  panel ??= createRollPanel(submit);
  void panel.render(true);
}

Hooks.once("init", () => {
  bridge = new GmBridge({
    onDeliver: deliver,
    onMirror: receiveMirror,
    users,
    offlineMessage: () => t("Offline"),
    onGmView: receiveGmView,
    onStatus: (connected) => {
      setGmConnected(connected);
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
  // The GM's sidebar tab: run play from Foundry (M3.5). Hidden from players.
  registerGmTab({
    submit: async (action) => {
      const result = await bridge.submit(action);
      if (!result.ok) ui.notifications.warn(result.error);
    },
    command: (command) => bridge.command(command),
    openConsole,
  });
  CONFIG.queries[SUBMIT_QUERY] = handleSubmitQuery(bridge, () => t("Offline"));
  CONFIG.queries[VIEW_QUERY] = handleView;
  CONFIG.queries[REQUEST_VIEW_QUERY] = handleRequestView;
  CONFIG.queries[PRIVATE_QUERY] = handlePrivate;

  foundry.documents.collections.Actors.registerSheet(SYSTEM_ID, createTroubleshooterSheet({ submit, openConsole, openPanel }), {
    types: ["troubleshooter"],
    makeDefault: true,
    label: "Troubleshooter",
  });

  // Re-render open sheets and the roll panel whenever this client's view changes.
  onViewChange(() => {
    for (const actor of game.actors) if (actor.sheet.rendered) void actor.sheet.render();
    if (!game.user.isGM) {
      panel ??= createRollPanel(submit);
      refreshPanel(panel);
    }
  });
});

Hooks.once("ready", () => {
  void requestView();
});

// Keep the GM app's user list current.
Hooks.on("userConnected", () => bridge.sendUsers());

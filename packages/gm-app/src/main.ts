import {
  fullName,
  projectMirror,
  type Action,
  type BridgeUser,
  type GameEvent,
  type GameState,
  type Issuer,
  type RequestedAudience,
} from "@friend-computer/core";
import { isVttOriginAllowed, vttBridge } from "./bridge.js";
import { characterForm, readCharacterForm } from "./character-form.js";
import { describeAudience, describeEvent, describeIssuer, describeRoll, nameOf, setUserNames } from "./describe.js";
import { $, h } from "./dom.js";
import { creationPanel } from "./creation-view.js";
import { runPanel } from "./run-view.js";
import { sectorPanel } from "./map-view.js";
import { missionPanel } from "./mission-view.js";
import { npcPanel } from "./npc-view.js";
import { eventsPanel } from "./events-view.js";
import { clock, feedModel, feedPanel, hintsFor, runCommand, type FeedContext } from "./feed.js";
import { beatsPanel } from "./beats-view.js";
import { consequencePanel, detailPanel, failureViews, noteFailures, oraclePanel, queuedCards, queuedFor } from "./rulings-view.js";
import { assistLevels } from "@friend-computer/core";
import { debriefPanel } from "./debrief-view.js";
import { characterControls, characterStatus, combatPanel, requestCards, type PlayContext } from "./play-view.js";
import { itemEffectViews, prefillRequest, requestForm, rollCards } from "./rolls-view.js";
import { ServerLink } from "./server-link.js";

/**
 * The GM console: a client of the GM server (D21). It renders the server's state, sends
 * the GM's actions, and, when Foundry opened it, relays between Foundry and the server.
 */

const GM: Issuer = { kind: "gm" };

let state: GameState | undefined;
let users: readonly BridgeUser[] = [];

const characterName = (id: string) => {
  const c = state?.characters[id];
  return c ? fullName(c) : id;
};
const playerIds = () => users.filter((u) => !u.isGM).map((u) => u.id);

function showError(message: string | undefined): void {
  const error = $<HTMLParagraphElement>("#error");
  error.hidden = message === undefined;
  error.textContent = message ?? "";
}

// --- VTT link (when opened from Foundry) ----------------------------------------------------

const vtt = (() => {
  const origin = new URLSearchParams(location.search).get("foundryOrigin");
  const status = $<HTMLParagraphElement>("#vtt-status");
  if (!origin || !window.opener) return undefined;
  if (!isVttOriginAllowed(origin, localStorage, (msg) => confirm(msg))) {
    status.textContent = `Refused connection from ${origin}.`;
    return undefined;
  }
  const bridge = vttBridge({
    peer: window.opener as Window,
    origin,
    onStatus: (s) => {
      status.textContent = s === "connected" ? `Connected to ${origin}.` : s === "waiting" ? `Connecting to ${origin}…` : "VTT window closed.";
      if (s === "connected" && state) bridge.sendMirror(projectMirror(state, playerIds()));
      if (s === "connected") sendGmView();
    },
    onCommand: (command) => {
      if (state) void runCommand(feedContext(state), command);
    },
    onUsers: (list) => {
      users = list;
      setUserNames(list);
      renderUsers();
      render();
      if (state) bridge.sendMirror(projectMirror(state, playerIds()));
    },
  });
  return bridge;
})();

// --- Server link -----------------------------------------------------------------------------

const token = document.querySelector<HTMLMetaElement>('meta[name="fc-token"]')?.content ?? "";
const link = new ServerLink({
  url: `ws://${location.host}/ws?token=${encodeURIComponent(token)}`,
  onStatus: (s) => {
    $("#server-status").textContent =
      s === "connected" ? "GM server: connected." : s === "connecting" ? "GM server: connecting…" : "GM server: not reachable. Retrying…";
  },
  onUpdate: (next, events, gameDir) => {
    state = next;
    $("#game-dir").textContent = gameDir;
    for (const e of events) appendLog(e);
    clock.note(events, Date.now());
    noteFailures(events);
    render();
    vtt?.sendMirror(projectMirror(next, playerIds()));
    if (events.length > 0) vtt?.deliver(events).catch((error: unknown) => console.error("VTT delivery failed", error));
  },
});
// Time-based ideas (lulls, spotlight, the session clock) need a redraw now and then.
setInterval(() => {
  if (state) $("#feed").replaceChildren(feedPanel(feedContext(state)));
  sendGmView();
}, 30000);

/** The GM's VTT client gets the whole state and the feed, to run play from there (M3.5). */
function sendGmView(): void {
  if (state) vtt?.sendGmView({ state, feed: feedModel(state, clock, Date.now()), failures: failureViews(state), itemEffects: itemEffectViews(state) });
}
// Actions from Foundry arrive already stamped by the GM's Foundry client (adapter rule 1).
vtt?.connect((action) => link.submit(action));

async function submit(action: Action): Promise<boolean> {
  const result = await link.submit(action);
  showError(result.ok ? undefined : result.error);
  return result.ok;
}

// --- Rendering -------------------------------------------------------------------------------

function appendLog(e: GameEvent): void {
  const text = h("div", {}, describeEvent(e, characterName));
  if (e.type === "nodeRolled" && e.result.computerAttention) text.append(h("span", { class: "attention" }, " ⚠ Computer attention"));
  // A failed combat roll costs the roller a wound (p33); severity is the GM's call.
  const r = e.type === "rollUpdated" ? e.roll : undefined;
  if (r && e.type === "rollUpdated" && e.change === "closeMoxie" && r.effect === "attack" && r.outcome?.succeeded !== true) {
    text.append(
      " ",
      h(
        "button",
        { type: "button", onclick: () => void submit({ type: "applyWound", by: GM, characterId: r.characterId, wound: "generic", reason: `failed attack (roll #${String(r.id)})` }) },
        r.outcome === undefined ? "If it failed: wound the attacker" : "Wound the attacker (failed attack)",
      ),
    );
  }
  const meta = h("div", { class: "meta" }, `#${String(e.id)} · by ${describeIssuer(e.by)} · to ${describeAudience(e.audience)}`);
  $("#log").prepend(h("li", {}, text, meta));
}

function render(): void {
  if (!state) return;
  renderCharacters(state);
  renderRolls(state);
  renderDrafts(state);
  renderPlay(state);
  sendGmView();
}

function playContext(s: GameState): PlayContext {
  return {
    state: s,
    submit: (a: Action) => submit(a).then(() => undefined),
    nameOfPlayer: nameOf,
    prefillRoll: (characterId, action) => {
      document.querySelector<HTMLDetailsElement>("#request-details")?.setAttribute("open", "");
      prefillRequest(document.querySelector<HTMLFormElement>("#request form"), characterId, action);
    },
  };
}

function feedContext(s: GameState): FeedContext {
  return { state: s, submit, players: users.filter((u) => !u.isGM).map((u) => u.id), rerender: render, current: () => state ?? s };
}

function renderPlay(s: GameState): void {
  const ctx = playContext(s);
  const feed = feedContext(s);
  $("#feed").replaceChildren(feedPanel(feed));
  const levels = assistLevels(s);
  const queuedHere = (area: "rulings" | "pacing") => (levels[area] === "help" ? queuedCards(s, queuedFor(s, area), (a) => void submit(a)) : "");
  $("#hints-rulings").replaceChildren(hintsFor(feed, "rulings"), queuedHere("rulings"));
  $("#consequences").replaceChildren(consequencePanel(s, (a) => void submit(a), render));
  $("#oracle").replaceChildren(oraclePanel(s, (a) => void submit(a)));
  $("#details").replaceChildren(detailPanel(s, (a) => void submit(a)));
  $("#beats").replaceChildren(beatsPanel(s, (a) => void submit(a), clock));
  $("#run").replaceChildren(hintsFor(feed, "team"), runPanel(s, users, (a) => void submit(a), showError));
  $("#sector").replaceChildren(hintsFor(feed, "sector"), sectorPanel(s, (a) => void submit(a), render));
  $("#mission").replaceChildren(hintsFor(feed, "mission"), missionPanel(s, submit, showError));
  $("#events").replaceChildren(hintsFor(feed, "pacing"), queuedHere("pacing"), eventsPanel(s, (a) => void submit(a)));
  $("#npcs").replaceChildren(hintsFor(feed, "people"), npcPanel(s, (a) => void submit(a)));
  $("#debrief").replaceChildren(debriefPanel(s, (a) => void submit(a)));
  $("#creation").replaceChildren(creationPanel(s.creation, users, (a) => void submit(a), showError));
  $("#combat").replaceChildren(combatPanel(ctx, showError));
  const cards = requestCards(ctx);
  $("#requests").replaceChildren(...cards);
  $<HTMLParagraphElement>("#requests-empty").hidden = cards.length > 0;
}

/** Characters whose consequence controls are open, kept across re-renders. */
const openControls = new Set<string>();

function renderCharacters(s: GameState): void {
  $("#characters").replaceChildren(
    ...Object.values(s.characters).map((c) =>
      h(
        "li",
        {},
        h("strong", {}, fullName(c)),
        h("div", { class: "meta" }, `${c.owner ? nameOf(c.owner) : "GM-controlled"} · ${characterStatus(c)}`),
        h("div", { class: "actions" }, h("button", { type: "button", onclick: () => openEditor(c.id) }, "Edit")),
        (() => {
          const controls = characterControls(playContext(s), c);
          if (openControls.has(c.id) || controls.querySelector(".prompt")) controls.setAttribute("open", "");
          controls.addEventListener("toggle", () => {
            if ((controls as HTMLDetailsElement).open) openControls.add(c.id);
            else openControls.delete(c.id);
          });
          return controls;
        })(),
      ),
    ),
  );
  $<HTMLParagraphElement>("#characters-empty").hidden = Object.keys(s.characters).length > 0;
}

function openEditor(id: string | undefined): void {
  if (!state) return;
  const existing = id === undefined ? undefined : state.characters[id];
  const form = characterForm(existing, users);
  const del = existing
    ? h(
        "button",
        {
          type: "button",
          class: "danger",
          onclick: () => {
            if (!confirm(`Delete ${fullName(existing)}? This cannot be undone.`)) return;
            void submit({ type: "deleteCharacter", by: GM, characterId: existing.id }).then((ok) => ok && dialog.close());
          },
        },
        "Delete",
      )
    : null;
  const dialog = $<HTMLDialogElement>("#editor");
  form.append(
    h(
      "div",
      { class: "actions" },
      h("button", { type: "submit", class: "primary" }, existing ? "Save" : "Create"),
      h("button", { type: "button", onclick: () => dialog.close() }, "Close"),
      del,
    ),
  );
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const read = readCharacterForm(form, existing);
    if (typeof read === "string") return showError(read);
    const action: Action = existing
      ? { type: "updateCharacter", by: GM, characterId: existing.id, data: read.data, ...(read.reason !== undefined && { reason: read.reason }) }
      : { type: "createCharacter", by: GM, data: read.data };
    void submit(action).then((ok) => ok && dialog.close());
  });
  dialog.replaceChildren(h("h2", {}, existing ? `Edit ${fullName(existing)}` : "New Troubleshooter"), form);
  dialog.showModal();
}

function renderRolls(s: GameState): void {
  const ctx = { state: s, submit: (a: Action) => submit(a).then(() => undefined) };
  const holder = $<HTMLDivElement>("#request");
  // Keep a half-filled request form across updates; rebuild only when characters change.
  const key = Object.values(s.characters).map((c) => `${c.id}:${fullName(c)}`).join("|");
  if (holder.dataset.key !== key) {
    holder.dataset.key = key;
    holder.replaceChildren(requestForm(ctx));
  }
  $("#rolls").replaceChildren(...rollCards(ctx));
  $<HTMLParagraphElement>("#rolls-empty").hidden = s.rolls.length > 0;
}

function renderDrafts(s: GameState): void {
  const drafts = s.gate.drafts;
  $<HTMLParagraphElement>("#drafts-empty").hidden = drafts.length > 0;
  $("#drafts").replaceChildren(
    ...drafts.map((draft) => {
      const ev = draft.event;
      const text =
        ev.type === "nodeRolled"
          ? `${ev.label ? `${ev.label} — ` : ""}${describeRoll(ev.result)}`
          : ev.type === "noteSent"
            ? `Note to ${ev.to.map(nameOf).join(", ")}: ${ev.text}`
            : describeEvent({ ...ev, id: 0 }, characterName);
      return h(
        "li",
        {},
        h("div", {}, text),
        h("div", { class: "meta" }, `Draft #${String(draft.id)} · will go to ${describeAudience(ev.audience)}`),
        h(
          "div",
          { class: "actions" },
          h("button", { type: "button", onclick: () => void submit({ type: "approveDraft", by: GM, draftId: draft.id }) }, "Approve & send"),
          h("button", { type: "button", class: "danger", onclick: () => void submit({ type: "discardDraft", by: GM, draftId: draft.id }) }, "Discard"),
        ),
      );
    }),
  );
  $<HTMLInputElement>("#auto-node").checked = s.gate.autoPublish.includes("nodeRolled");
}

function renderUsers(): void {
  $("#vtt-users").replaceChildren(
    ...users.map((u) => h("li", {}, `${u.name}${u.isGM ? " (GM)" : ""}${u.active ? "" : " — offline"}`, h("div", { class: "meta" }, `id ${u.id}`))),
  );
}

// --- Static controls ---------------------------------------------------------------------------

$<HTMLButtonElement>("#new-character").addEventListener("click", () => openEditor(undefined));
$<HTMLInputElement>("#auto-node").addEventListener("change", (event) => {
  const enabled = (event.currentTarget as HTMLInputElement).checked;
  void submit({ type: "setAutoPublish", by: GM, eventType: "nodeRolled", enabled });
});
$<HTMLFormElement>("#quick-roll").addEventListener("submit", (event) => {
  event.preventDefault();
  const f = new FormData(event.currentTarget as HTMLFormElement);
  const audience: RequestedAudience = f.get("audience") === "all" ? { kind: "all" } : { kind: "gm" };
  const label = String(f.get("label") ?? "").trim();
  void submit({
    type: "rollNode",
    by: GM,
    node: Number(f.get("node")),
    treasonStars: Number(f.get("treasonStars") ?? 0),
    audience,
    ...(label !== "" && { label }),
    ...(f.get("preApproved") !== null && { preApproved: true as const }),
  });
});

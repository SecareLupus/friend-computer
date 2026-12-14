import {
  startHost,
  type Action,
  type Adapter,
  type BridgeUser,
  type GameEvent,
  type Host,
  type Issuer,
  type RequestedAudience,
} from "@friend-computer/core";
import { isVttOriginAllowed, vttBridge } from "./bridge.js";
import { describeAudience, describeEvent, describeIssuer, describeRoll, nameOf, setUserNames } from "./describe.js";
import { webStorageStore } from "./store.js";

const STORAGE_KEY = "friend-computer:state";
const GM: Issuer = { kind: "gm" };

function $<T extends Element>(selector: string): T {
  const el = document.querySelector<T>(selector);
  if (!el) throw new Error(`missing element ${selector}`);
  return el;
}

/** The GM console's own output device: it sees every event (GM view). */
function consolePanel(): Adapter {
  return {
    id: "gm-console",
    deliver(events) {
      for (const e of events) appendLog(e);
      return Promise.resolve();
    },
    connect() {
      return () => undefined;
    },
  };
}

function appendLog(e: GameEvent): void {
  const li = document.createElement("li");
  const text = document.createElement("div");
  text.textContent = describeEvent(e);
  if (e.type === "nodeRolled" && e.result.computerAttention) {
    const flag = document.createElement("span");
    flag.className = "attention";
    flag.textContent = " ⚠ Computer attention";
    text.append(flag);
  }
  const meta = document.createElement("div");
  meta.className = "meta";
  meta.textContent = `#${String(e.id)} · by ${describeIssuer(e.by)} · to ${describeAudience(e.audience)}`;
  li.append(text, meta);
  $("#log").prepend(li);
}

function renderDrafts(host: Host): void {
  const list = $<HTMLUListElement>("#drafts");
  list.replaceChildren();
  const drafts = host.state.gate.drafts;
  $<HTMLParagraphElement>("#drafts-empty").hidden = drafts.length > 0;
  for (const draft of drafts) {
    const li = document.createElement("li");
    const text = document.createElement("div");
    const ev = draft.event;
    text.textContent =
      ev.type === "nodeRolled" ? `${ev.label ? `${ev.label} — ` : ""}${describeRoll(ev.result)}` : `Note to ${ev.to.map(nameOf).join(", ")}: ${ev.text}`;
    const meta = document.createElement("div");
    meta.className = "meta";
    meta.textContent = `Draft #${String(draft.id)} · will go to ${describeAudience(ev.audience)}`;
    const actions = document.createElement("div");
    actions.className = "actions";
    const approve = button("Approve & send", () => submit(host, { type: "approveDraft", by: GM, draftId: draft.id }));
    const discard = button("Discard", () => submit(host, { type: "discardDraft", by: GM, draftId: draft.id }));
    discard.className = "danger";
    actions.append(approve, discard);
    li.append(text, meta, actions);
    list.append(li);
  }
  $<HTMLInputElement>("#auto-node").checked = host.state.gate.autoPublish.includes("nodeRolled");
}

function button(label: string, onClick: () => void): HTMLButtonElement {
  const b = document.createElement("button");
  b.type = "button";
  b.textContent = label;
  b.addEventListener("click", onClick);
  return b;
}

async function submit(host: Host, action: Action): Promise<void> {
  const error = $<HTMLParagraphElement>("#error");
  const result = await host.submit(action);
  error.hidden = result.ok;
  if (!result.ok) error.textContent = result.error;
  renderDrafts(host);
}

function readRollForm(form: HTMLFormElement): Action {
  const data = new FormData(form);
  const str = (name: string) => {
    const v = data.get(name);
    return typeof v === "string" ? v.trim() : "";
  };
  const by: Issuer = str("by") === "player" ? { kind: "player", playerId: str("playerId") || "player" } : GM;
  const kind = str("audience");
  const audience: RequestedAudience =
    kind === "players"
      ? { kind: "players", playerIds: str("playerIds").split(",").map((s) => s.trim()).filter(Boolean) }
      : kind === "gm" || kind === "actor-only"
        ? { kind }
        : { kind: "all" };
  const label = str("label");
  return {
    type: "rollNode",
    by,
    node: Number(str("node")),
    treasonStars: Number(str("treasonStars") || "0"),
    audience,
    ...(label !== "" && { label }),
    ...(data.get("preApproved") !== null && { preApproved: true as const }),
  };
}

/** Connect to the VTT that opened this window, if any and if the GM allows it. */
function vttAdapter(): Adapter | undefined {
  const origin = new URLSearchParams(location.search).get("foundryOrigin");
  const status = $<HTMLParagraphElement>("#vtt-status");
  if (!origin || !window.opener) return undefined;
  if (!isVttOriginAllowed(origin, localStorage, (msg) => confirm(msg))) {
    status.textContent = `Refused connection from ${origin}.`;
    return undefined;
  }
  return vttBridge({
    peer: window.opener as Window,
    origin,
    onStatus: (s) => {
      status.textContent =
        s === "connected" ? `Connected to ${origin}.` : s === "waiting" ? `Connecting to ${origin}…` : "VTT window closed.";
    },
    onUsers: renderUsers,
  });
}

function renderUsers(users: readonly BridgeUser[]): void {
  setUserNames(users);
  const list = $<HTMLUListElement>("#vtt-users");
  list.replaceChildren(
    ...users.map((u) => {
      const li = document.createElement("li");
      li.textContent = `${u.name}${u.isGM ? " (GM)" : ""}${u.active ? "" : " — offline"}`;
      const meta = document.createElement("div");
      meta.className = "meta";
      meta.textContent = `id ${u.id}`;
      li.append(meta);
      return li;
    }),
  );
}

async function main(): Promise<void> {
  const store = webStorageStore(localStorage, STORAGE_KEY);
  const vtt = vttAdapter();
  const host = await startHost({
    store,
    adapters: vtt ? [consolePanel(), vtt] : [consolePanel()],
    seed: crypto.randomUUID(),
    onDeliveryFailure: (f) => console.error(`delivery to ${f.adapterId} failed`, f.error),
  });
  renderDrafts(host);

  $<HTMLFormElement>("#roll-form").addEventListener("submit", (event) => {
    event.preventDefault();
    void submit(host, readRollForm(event.currentTarget as HTMLFormElement));
  });
  $<HTMLInputElement>("#auto-node").addEventListener("change", (event) => {
    const enabled = (event.currentTarget as HTMLInputElement).checked;
    void submit(host, { type: "setAutoPublish", by: GM, eventType: "nodeRolled", enabled });
  });
  $<HTMLButtonElement>("#reset").addEventListener("click", () => {
    if (!confirm("Start a new game? This erases the current game state.")) return;
    store.clear();
    location.reload();
  });
}

void main();

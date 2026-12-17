import {
  envelope,
  parseBridgeMessage,
  type Action,
  type Adapter,
  type BridgeMessage,
  type BridgeUser,
  type ConsoleCommand,
  type GmView,
  type Mirror,
  type SubmitResult,
} from "@friend-computer/core";

export interface VttBridgeOptions {
  /** The VTT window that opened this app. */
  readonly peer: Window;
  /** Exact origin the VTT runs on; messages from anywhere else are ignored. */
  readonly origin: string;
  readonly onUsers: (users: readonly BridgeUser[]) => void;
  readonly onStatus: (status: "waiting" | "connected" | "closed") => void;
  /** Console commands from the VTT's GM panel (M3.5). */
  readonly onCommand?: (command: ConsoleCommand) => void;
}

/*
 * Since D21 the console is a client of the GM server: it relays between the VTT that
 * opened it (postMessage) and the server (WebSocket). The engine runs in the server.
 */

/**
 * Adapter for a VTT GM client reached over window.postMessage (M0 link candidate 1).
 * The VTT stamps `by` from its authenticated user before submitting (adapter rule 1).
 */
export function vttBridge(options: VttBridgeOptions): Adapter & { sendMirror(mirror: Mirror): void; sendGmView(view: GmView): void } {
  const post = (message: BridgeMessage) => {
    options.peer.postMessage(envelope(message), options.origin);
  };
  let poll: ReturnType<typeof setInterval> | undefined;

  return {
    id: "vtt-bridge",
    sendMirror(mirror) {
      if (!options.peer.closed) post({ type: "mirror", mirror });
    },
    sendGmView(view) {
      if (!options.peer.closed) post({ type: "gmView", view });
    },
    deliver(events) {
      if (options.peer.closed) return Promise.reject(new Error("VTT window is closed"));
      post({ type: "deliver", events });
      return Promise.resolve();
    },
    connect(submit: (action: Action) => Promise<SubmitResult>) {
      const onMessage = (event: MessageEvent) => {
        if (event.source !== options.peer || event.origin !== options.origin) return;
        const message = parseBridgeMessage(event.data);
        if (!message) return;
        switch (message.type) {
          case "hello":
            options.onStatus("connected");
            return;
          case "users":
            options.onUsers(message.users);
            return;
          case "submit":
            void submit(message.action).then((result) => post({ type: "result", id: message.id, result }));
            return;
          case "command":
            options.onCommand?.(message.command);
            return;
          default:
            return; // host-bound messages only
        }
      };
      window.addEventListener("message", onMessage);
      options.onStatus("waiting");
      post({ type: "welcome" });
      poll = setInterval(() => {
        if (options.peer.closed) {
          options.onStatus("closed");
          clearInterval(poll);
        }
      }, 2000);
      return () => {
        window.removeEventListener("message", onMessage);
        clearInterval(poll);
      };
    },
  };
}

const ALLOWED_KEY = "friend-computer:allowed-vtt-origins";

/**
 * Decide whether to accept a VTT at `origin`. Any website could open this localhost
 * app in a popup, so a new origin needs the GM's explicit confirmation once.
 */
export function isVttOriginAllowed(origin: string, storage: Storage, ask: (message: string) => boolean): boolean {
  let normalised: string;
  try {
    normalised = new URL(origin).origin;
  } catch {
    return false;
  }
  if (normalised !== origin) return false;
  const raw = storage.getItem(ALLOWED_KEY);
  const allowed = raw ? (JSON.parse(raw) as string[]) : [];
  if (allowed.includes(origin)) return true;
  if (!ask(`Allow the VTT at ${origin} to connect to Friend Computer?\n\nOnly accept if this is your Foundry address.`)) {
    return false;
  }
  storage.setItem(ALLOWED_KEY, JSON.stringify([...allowed, origin]));
  return true;
}

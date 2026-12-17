import {
  envelope,
  parseBridgeMessage,
  type Action,
  type BridgeMessage,
  type BridgeUser,
  type ConsoleCommand,
  type GameEvent,
  type GmView,
  type Mirror,
  type SubmitResult,
} from "@friend-computer/core";
import { SUBMIT_TIMEOUT_MS } from "./constants.js";

export interface GmBridgeOptions {
  /** Called with events the host delivers, in id order. */
  readonly onDeliver: (events: readonly GameEvent[]) => Promise<void>;
  /** Called with each projection the host sends (D9 mirror). */
  readonly onMirror: (mirror: Mirror) => void;
  /** Current platform users, sent to the host on connect and on change. */
  readonly users: () => BridgeUser[];
  /** Looked up when needed: translations are not loaded yet at `init`. */
  readonly offlineMessage: () => string;
  readonly onStatus?: (connected: boolean) => void;
  /** The GM view for the GM's sidebar tab (M3.5); kept in memory only. */
  readonly onGmView?: (view: GmView) => void;
}

/**
 * Runs in the GM's Foundry client only. Opens the GM app as a popup and talks to it
 * with window.postMessage (M0 link candidate 1). Messages are accepted only from the
 * popup's window and the configured origin.
 */
export class GmBridge {
  readonly #options: GmBridgeOptions;
  #window: Window | null = null;
  #origin = "";
  #connected = false;
  #closedPoll: ReturnType<typeof setInterval> | undefined;
  #deliveries: Promise<void> = Promise.resolve();
  readonly #pending = new Map<string, (result: SubmitResult) => void>();

  constructor(options: GmBridgeOptions) {
    this.#options = options;
    window.addEventListener("message", (event) => this.#onMessage(event));
  }

  get connected(): boolean {
    return this.#connected && this.#window !== null && !this.#window.closed;
  }

  /** Open (or focus) the GM app. Must be called from a user gesture or popups are blocked. */
  open(url: string): void {
    if (this.#window && !this.#window.closed) {
      this.#window.focus();
      return;
    }
    const target = new URL(url);
    target.searchParams.set("foundryOrigin", window.location.origin);
    this.#origin = target.origin;
    this.#window = window.open(target.toString(), "friend-computer-gm", "popup,width=1200,height=850");
    if (!this.#window) {
      ui.notifications.error("Your browser blocked the GM console popup. Allow popups for this site.");
      return;
    }
    clearInterval(this.#closedPoll);
    this.#closedPoll = setInterval(() => {
      if (this.#window?.closed) this.#setConnected(false);
    }, 2000);
  }

  /** Forward a stamped action to the host. Resolves offline if the host is not connected. */
  submit(action: Action): Promise<SubmitResult> {
    if (!this.connected) return Promise.resolve({ ok: false, error: this.#options.offlineMessage() });
    const id = foundry.utils.randomID();
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.#pending.delete(id);
        resolve({ ok: false, error: this.#options.offlineMessage() });
      }, SUBMIT_TIMEOUT_MS);
      this.#pending.set(id, (result) => {
        clearTimeout(timer);
        resolve(result);
      });
      this.#post({ type: "submit", id, action });
    });
  }

  /** Ask the console to do something only it can (M3.5). */
  command(command: ConsoleCommand): void {
    if (this.connected) this.#post({ type: "command", command });
    else ui.notifications.warn(this.#options.offlineMessage());
  }

  sendUsers(): void {
    if (this.connected) this.#post({ type: "users", users: this.#options.users() });
  }

  #post(message: BridgeMessage): void {
    this.#window?.postMessage(envelope(message), this.#origin);
  }

  #setConnected(connected: boolean): void {
    if (this.#connected === connected) return;
    this.#connected = connected;
    if (!connected) {
      for (const resolve of this.#pending.values()) resolve({ ok: false, error: this.#options.offlineMessage() });
      this.#pending.clear();
    }
    this.#options.onStatus?.(connected);
  }

  #onMessage(event: MessageEvent): void {
    if (!this.#window || event.source !== this.#window || event.origin !== this.#origin) return;
    const message = parseBridgeMessage(event.data);
    if (!message) return;
    switch (message.type) {
      case "welcome":
        this.#setConnected(true);
        this.#post({ type: "hello", platform: "foundry" });
        this.#post({ type: "users", users: this.#options.users() });
        return;
      case "result":
        this.#pending.get(message.id)?.(message.result);
        this.#pending.delete(message.id);
        return;
      case "mirror":
        this.#options.onMirror(message.mirror);
        return;
      case "gmView":
        this.#options.onGmView?.(message.view);
        return;
      case "deliver": {
        const events = message.events;
        // Keep chat in event order even if rendering is slow.
        this.#deliveries = this.#deliveries.then(() => this.#options.onDeliver(events)).catch((error: unknown) => {
          console.error("friend-computer | delivery failed", error);
        });
        return;
      }
      default:
        return; // VTT-bound messages only
    }
  }
}

import type { Action, GameEvent, GameState, ServerMessage, SubmitResult } from "@friend-computer/core";

export type LinkStatus = "connecting" | "connected" | "disconnected";

export interface ServerLinkOptions {
  readonly url: string;
  readonly onUpdate: (state: GameState, events: readonly GameEvent[], gameDir: string) => void;
  readonly onStatus: (status: LinkStatus) => void;
}

/**
 * The console's connection to the GM server (D21). Reconnects on its own; actions sent
 * while disconnected fail at once rather than queueing (D9).
 */
export class ServerLink {
  readonly #options: ServerLinkOptions;
  #ws: WebSocket | undefined;
  #retry = 500;
  readonly #pending = new Map<string, (result: SubmitResult) => void>();

  constructor(options: ServerLinkOptions) {
    this.#options = options;
    this.#connect();
  }

  get connected(): boolean {
    return this.#ws?.readyState === WebSocket.OPEN;
  }

  submit(action: Action): Promise<SubmitResult> {
    const ws = this.#ws;
    if (!ws || ws.readyState !== WebSocket.OPEN) return Promise.resolve({ ok: false, error: "The GM server is not reachable." });
    const id = crypto.randomUUID();
    return new Promise((resolve) => {
      this.#pending.set(id, resolve);
      ws.send(JSON.stringify({ type: "submit", id, action }));
    });
  }

  #connect(): void {
    this.#options.onStatus("connecting");
    const ws = new WebSocket(this.#options.url);
    this.#ws = ws;
    ws.addEventListener("open", () => {
      this.#retry = 500;
      this.#options.onStatus("connected");
    });
    ws.addEventListener("message", (event: MessageEvent<string>) => {
      const message = JSON.parse(event.data) as ServerMessage;
      if (message.type === "update") this.#options.onUpdate(message.state, message.events, message.gameDir);
      else {
        this.#pending.get(message.id)?.(message.result);
        this.#pending.delete(message.id);
      }
    });
    ws.addEventListener("close", () => {
      for (const resolve of this.#pending.values()) resolve({ ok: false, error: "Lost the connection to the GM server." });
      this.#pending.clear();
      this.#options.onStatus("disconnected");
      setTimeout(() => this.#connect(), this.#retry);
      this.#retry = Math.min(this.#retry * 2, 10_000);
    });
  }
}

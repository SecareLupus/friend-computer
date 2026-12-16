import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { extname, join, normalize, resolve, sep } from "node:path";
import {
  parseConsoleMessage,
  startHost,
  type GameEvent,
  type GameState,
  type Host,
  type ServerMessage,
} from "@friend-computer/core";
import { WebSocketServer, type WebSocket } from "ws";
import { injectToken, isAllowedHost, isAllowedOrigin, newToken, tokenMatches } from "./security.js";
import { openDiskStore, type DiskStore } from "./store.js";

export interface ServerOptions {
  readonly port: number;
  /** Folder for this game's log and snapshots. */
  readonly gameDir: string;
  /** The gm-app package folder: its `dist/` is served, or its source through Vite in dev. */
  readonly consoleRoot: string;
  /** Serve the console through Vite (dev only). */
  readonly dev?: boolean;
  /** Fixed token (tests). Otherwise a new one per launch. */
  readonly token?: string;
  readonly log?: (message: string) => void;
}

export interface RunningServer {
  readonly url: string;
  readonly token: string;
  readonly host: Host;
  close(): Promise<void>;
}

/**
 * The console needs the loaded mission pack's name and sections, not its grammar (the
 * engine expands it). Leaving the grammar out keeps updates small with a big imported pack.
 * Delta updates are a later step (M2 plan).
 */
export function forConsole(state: GameState): GameState {
  return state.missionPack ? { ...state, missionPack: { ...state.missionPack, grammar: {} } } : state;
}

const MAX_MESSAGE_BYTES = 1_000_000;
const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".map": "application/json",
  ".ico": "image/x-icon",
};

/** Start the GM server (D21) on 127.0.0.1 only. */
export async function startServer(options: ServerOptions): Promise<RunningServer> {
  const log = options.log ?? ((m: string) => console.log(m));
  const token = options.token ?? newToken();
  const store: DiskStore = await openDiskStore(options.gameDir, { warn: log });
  const sockets = new Set<WebSocket>();
  /** Port actually bound (differs from options.port only when that is 0, in tests). */
  let port = options.port;

  const send = (ws: WebSocket, message: ServerMessage) => ws.send(JSON.stringify(message));
  const update = (state: GameState, events: readonly GameEvent[]): ServerMessage => ({
    type: "update",
    state: forConsole(state),
    events,
    gameDir: options.gameDir,
  });

  const host = await startHost({
    store,
    adapters: [],
    seed: randomUUID(),
    onCommitted: (state, events) => {
      for (const ws of sockets) send(ws, update(state, events));
    },
  });

  // --- HTTP: the console page and its assets -------------------------------------------
  type Middleware = (req: IncomingMessage, res: ServerResponse, next: () => void) => void;
  let vite: { middlewares: Middleware; transformIndexHtml(url: string, html: string): Promise<string>; close(): Promise<void> } | undefined;
  if (options.dev) {
    const { createServer: createVite } = await import("vite");
    vite = await createVite({
      root: options.consoleRoot,
      configFile: join(options.consoleRoot, "vite.config.ts"),
      server: { middlewareMode: true, hmr: false },
      appType: "custom",
      logLevel: "warn",
    });
  }
  const distRoot = resolve(options.consoleRoot, "dist");

  async function serveIndex(res: ServerResponse, url: string): Promise<void> {
    const raw = vite
      ? await vite.transformIndexHtml(url, await readFile(join(options.consoleRoot, "index.html"), "utf8"))
      : await readFile(join(distRoot, "index.html"), "utf8");
    res.writeHead(200, { "Content-Type": TYPES[".html"], "Cache-Control": "no-store", ...SECURITY_HEADERS });
    res.end(injectToken(raw, token));
  }

  async function serveStatic(res: ServerResponse, pathname: string): Promise<void> {
    const file = resolve(distRoot, normalize(`.${decodeURIComponent(pathname)}`));
    if (!file.startsWith(distRoot + sep)) return void end(res, 404, "Not found");
    try {
      const body = await readFile(file);
      res.writeHead(200, { "Content-Type": TYPES[extname(file)] ?? "application/octet-stream", ...SECURITY_HEADERS });
      res.end(body);
    } catch {
      end(res, 404, "Not found");
    }
  }

  const http = createServer((req, res) => {
    if (!isAllowedHost(req.headers.host, port)) return void end(res, 403, "Forbidden host");
    if (req.method !== "GET" && req.method !== "HEAD") return void end(res, 405, "Method not allowed");
    const url = new URL(req.url ?? "/", "http://localhost");
    if (url.pathname === "/" || url.pathname === "/index.html") {
      serveIndex(res, req.url ?? "/").catch((e: unknown) => end(res, 500, String(e)));
      return;
    }
    if (vite) {
      vite.middlewares(req, res, () => end(res, 404, "Not found"));
      return;
    }
    serveStatic(res, url.pathname).catch((e: unknown) => end(res, 500, String(e)));
  });

  // --- WebSocket: the console link --------------------------------------------------------
  const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_MESSAGE_BYTES });
  http.on("upgrade", (req, socket, head) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    const ok =
      url.pathname === "/ws" &&
      isAllowedHost(req.headers.host, port) &&
      isAllowedOrigin(req.headers.origin, port) &&
      tokenMatches(url.searchParams.get("token"), token);
    if (!ok) {
      socket.write("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      sockets.add(ws);
      ws.on("close", () => sockets.delete(ws));
      ws.on("message", (data) => {
        let parsed: unknown;
        try {
          parsed = JSON.parse(String(data));
        } catch {
          return;
        }
        const message = parseConsoleMessage(parsed);
        if (!message) return;
        void host.submit(message.action).then((result) => send(ws, { type: "result", id: message.id, result }));
      });
      send(ws, update(host.state, []));
    });
  });

  await new Promise<void>((ok, fail) => {
    http.once("error", fail);
    http.listen(options.port, "127.0.0.1", () => ok());
  });
  port = (http.address() as AddressInfo).port;
  const url = `http://localhost:${String(port)}/`;
  log(`Friend Computer GM server: ${url}  (game: ${options.gameDir})`);

  return {
    url,
    token,
    host,
    async close() {
      for (const ws of sockets) ws.close();
      wss.close();
      await new Promise<void>((ok) => http.close(() => ok()));
      await vite?.close();
      host.close();
      await store.snapshot();
    },
  };
}

const SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  // The console may be opened by Foundry as a popup, but never framed.
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "no-referrer",
};

function end(res: ServerResponse, status: number, text: string): void {
  if (res.headersSent) return void res.end();
  res.writeHead(status, { "Content-Type": "text/plain; charset=utf-8", ...SECURITY_HEADERS });
  res.end(text);
}

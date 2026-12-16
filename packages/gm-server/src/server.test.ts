import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { WebSocket } from "ws";
import { apply, blankCharacter, createGameState, type Action, type ServerMessage } from "@friend-computer/core";
import { injectToken, isAllowedHost, isAllowedOrigin, tokenMatches } from "./security.js";
import { forConsole, startServer, type RunningServer } from "./server.js";
import { appendRaw, openDiskStore } from "./store.js";

const gm = { kind: "gm" } as const;
const create = (name: string): Action => ({ type: "createCharacter", by: gm, data: { ...blankCharacter(name), owner: "alice" } });
const roll: Action = { type: "rollNode", by: gm, node: 3, audience: { kind: "gm" } };

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "fc-server-"));
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe("security checks (D21)", () => {
  it("accepts only loopback hosts on our port", () => {
    expect(isAllowedHost("localhost:47321", 47321)).toBe(true);
    expect(isAllowedHost("127.0.0.1:47321", 47321)).toBe(true);
    expect(isAllowedHost("evil.example:47321", 47321)).toBe(false); // DNS rebinding
    expect(isAllowedHost("localhost:1234", 47321)).toBe(false);
    expect(isAllowedHost(undefined, 47321)).toBe(false);
  });

  it("accepts only our own origin", () => {
    expect(isAllowedOrigin("http://localhost:47321", 47321)).toBe(true);
    expect(isAllowedOrigin("http://192.168.1.195:30000", 47321)).toBe(false);
    expect(isAllowedOrigin("https://localhost:47321", 47321)).toBe(false);
    expect(isAllowedOrigin(undefined, 47321)).toBe(false);
  });

  it("compares tokens exactly", () => {
    expect(tokenMatches("abc", "abc")).toBe(true);
    expect(tokenMatches("abd", "abc")).toBe(false);
    expect(tokenMatches("ab", "abc")).toBe(false);
    expect(tokenMatches(null, "abc")).toBe(false);
    expect(injectToken("<head></head>", "t")).toContain('<meta name="fc-token" content="t" />');
  });
});

describe("disk store", () => {
  it("replays the log to exactly the committed state", async () => {
    const store = await openDiskStore(dir, { snapshotEvery: 3 });
    expect(await store.load()).toBeUndefined();
    let state = createGameState("disk");
    await store.initialize!(state);
    for (const a of [create("Ann"), roll, create("Ben"), roll, roll]) {
      const r = apply(state, a);
      if (!r.ok) throw new Error(r.error);
      state = r.state;
      await store.commit(a, state);
    }
    const reopened = await openDiskStore(dir, { snapshotEvery: 3 });
    expect(await reopened.load()).toEqual(state);
  });

  it("drops a partial last entry from a crash mid-write and keeps going", async () => {
    const store = await openDiskStore(dir);
    let state = createGameState("crash");
    await store.initialize!(state);
    const r = apply(state, create("Ann"));
    if (!r.ok) throw new Error(r.error);
    state = r.state;
    await store.commit(create("Ann"), state);
    await appendRaw(dir, '{"seq":2,"action":{"type":"rollN');

    const warnings: string[] = [];
    const reopened = await openDiskStore(dir, { warn: (m) => warnings.push(m) });
    expect(await reopened.load()).toEqual(state);
    expect(warnings[0]).toContain("partial last entry");
    expect(await readFile(join(dir, "actions.jsonl"), "utf8")).toMatch(/\}\n$/);

    // New actions append cleanly after the repair.
    const r2 = apply(state, roll);
    if (!r2.ok) throw new Error(r2.error);
    await reopened.commit(roll, r2.state);
    expect(await (await openDiskStore(dir)).load()).toEqual(r2.state);
  });

  it("refuses a log without its starting snapshot", async () => {
    await writeFile(join(dir, "actions.jsonl"), "");
    await expect((await openDiskStore(dir)).load()).rejects.toThrow("snapshot.json is missing");
  });
});

describe("GM server", () => {
  const TOKEN = "test-token";
  let server: RunningServer | undefined;
  let consoleRoot: string;

  beforeEach(async () => {
    consoleRoot = join(dir, "gm-app");
    await mkdir(join(consoleRoot, "dist"), { recursive: true });
    await writeFile(join(consoleRoot, "dist", "index.html"), "<html><head></head><body>console</body></html>");
  });
  afterEach(async () => {
    await server?.close();
    server = undefined;
  });

  const start = async () => {
    server = await startServer({ port: 0, gameDir: join(dir, "game"), consoleRoot, token: TOKEN, log: () => undefined });
    return server;
  };
  const portOf = (s: RunningServer) => Number(new URL(s.url).port);

  function get(port: number, host: string): Promise<{ status: number; body: string }> {
    return new Promise((ok, fail) => {
      const req = request({ host: "127.0.0.1", port, path: "/", headers: { Host: host } }, (res) => {
        let body = "";
        res.on("data", (c: Buffer) => (body += c.toString()));
        res.on("end", () => ok({ status: res.statusCode ?? 0, body }));
      });
      req.on("error", fail);
      req.end();
    });
  }

  function connect(port: number, opts: { token?: string; origin?: string } = {}): Promise<{ ws: WebSocket; first: ServerMessage }> {
    return new Promise((ok, fail) => {
      const ws = new WebSocket(`ws://127.0.0.1:${String(port)}/ws?token=${opts.token ?? TOKEN}`, {
        headers: { Origin: opts.origin ?? `http://localhost:${String(port)}`, Host: `localhost:${String(port)}` },
      });
      ws.once("message", (data) => ok({ ws, first: JSON.parse(String(data)) as ServerMessage }));
      ws.once("unexpected-response", (_req, res) => fail(new Error(`HTTP ${String(res.statusCode)}`)));
      ws.once("error", fail);
    });
  }

  function submit(ws: WebSocket, action: Action): Promise<ServerMessage> {
    return new Promise((ok) => {
      const id = Math.random().toString(36);
      const onMessage = (data: unknown) => {
        const m = JSON.parse(String(data)) as ServerMessage;
        if (m.type === "result" && m.id === id) {
          ws.off("message", onMessage);
          ok(m);
        }
      };
      ws.on("message", onMessage);
      ws.send(JSON.stringify({ type: "submit", id, action }));
    });
  }

  it("serves the console with the token only to allowed hosts", async () => {
    const s = await start();
    const good = await get(portOf(s), `localhost:${String(portOf(s))}`);
    expect(good.status).toBe(200);
    expect(good.body).toContain(`content="${TOKEN}"`);
    const rebinding = await get(portOf(s), `evil.example:${String(portOf(s))}`);
    expect(rebinding.status).toBe(403);
    expect(rebinding.body).not.toContain(TOKEN);
  });

  it("rejects sockets with a wrong token or origin", async () => {
    const s = await start();
    await expect(connect(portOf(s), { token: "wrong" })).rejects.toThrow("HTTP 403");
    await expect(connect(portOf(s), { origin: "https://evil.example" })).rejects.toThrow("HTTP 403");
    await expect(connect(portOf(s), { origin: "http://192.168.1.195:30000" })).rejects.toThrow("HTTP 403");
  });

  it("applies actions, broadcasts updates, and survives a restart", async () => {
    let s = await start();
    const { ws, first } = await connect(portOf(s));
    expect(first).toMatchObject({ type: "update", events: [] });
    const result = await submit(ws, create("Ann"));
    expect(result).toMatchObject({ type: "result", result: { ok: true } });
    const bad = await submit(ws, { type: "launchNukes", by: gm } as never);
    expect(bad).toMatchObject({ result: { ok: false } });
    ws.close();
    const before = s.host.state;
    await s.close();

    s = await start();
    expect(s.host.state).toEqual(before);
    expect(s.host.state.characters.c1?.name).toBe("Ann");
  });
});

describe("forConsole", () => {
  it("leaves the mission pack's grammar out of console updates", () => {
    const pack = { id: "p", name: "P", grammar: { a: [{ value: "x", weight: 1 }] }, sections: [{ title: "A", expr: "{a}", audience: "players" as const }] };
    const r = apply(createGameState("c"), { type: "setMissionPack", by: { kind: "gm" }, pack });
    if (!r.ok) throw new Error(r.error);
    expect(forConsole(r.state).missionPack).toEqual({ ...pack, grammar: {} });
    expect(r.state.missionPack?.grammar).toEqual(pack.grammar);
  });
});

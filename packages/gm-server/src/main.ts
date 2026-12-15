#!/usr/bin/env node
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { startServer } from "./server.js";

const USAGE = `friend-computer — the Friend Computer GM server

Options:
  --game <name>      Game to open or create (default: "default")
  --data-dir <dir>   Where games are kept (default: $XDG_DATA_HOME/friend-computer or ~/.local/share/friend-computer)
  --port <n>         Port on 127.0.0.1 (default: 47321)
  --dev              Serve the console from source through Vite
  --help`;

const { values } = parseArgs({
  options: {
    game: { type: "string", default: "default" },
    "data-dir": { type: "string" },
    port: { type: "string", default: "47321" },
    dev: { type: "boolean", default: false },
    help: { type: "boolean", default: false },
  },
});

if (values.help) {
  console.log(USAGE);
  process.exit(0);
}
if (!/^[A-Za-z0-9_-]{1,64}$/.test(values.game)) {
  console.error("--game may contain only letters, digits, - and _");
  process.exit(2);
}
const port = Number(values.port);
if (!Number.isInteger(port) || port < 1024 || port > 65535) {
  console.error("--port must be 1024–65535");
  process.exit(2);
}

const dataDir = resolve(values["data-dir"] ?? join(process.env.XDG_DATA_HOME ?? join(homedir(), ".local", "share"), "friend-computer"));
const here = dirname(fileURLToPath(import.meta.url));
const server = await startServer({
  port,
  gameDir: join(dataDir, "games", values.game),
  consoleRoot: resolve(here, "..", "..", "gm-app"),
  dev: values.dev,
});

let closing = false;
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    if (closing) return;
    closing = true;
    server.close().then(
      () => process.exit(0),
      (error: unknown) => {
        console.error(error);
        process.exit(1);
      },
    );
  });
}

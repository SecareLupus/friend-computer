// Shared harness for the GM-assist play-throughs (M3 Phase F): a fresh GM server, Foundry
// logins with Playwright, and the GM console. Same world and users as play-through.mjs.
import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

export const FOUNDRY = process.env.FC_FOUNDRY_URL ?? "http://localhost:30000";
export const GM_NAME = process.env.FC_GM ?? "Gamemaster";
export const [P2_NAME, P3_NAME] = (process.env.FC_PLAYERS ?? "Player2,Player3").split(",");
const PORT = 47321;
const HEADED = process.env.FC_HEADED === "1";
const ROOT = fileURLToPath(new URL("..", import.meta.url));
export const RUN = `run${Date.now().toString(36)}`;
export const log = (...a) => console.log(...a);

export async function step(name, fn) {
  try {
    const r = await fn();
    log(`✅ ${name}${typeof r === "string" ? ` — ${r}` : ""}`);
    return r;
  } catch (e) {
    log(`❌ ${name} — ${String(e).split("\n")[0]}`);
    throw e;
  }
}

/** Run a scripted session: fresh game, GM + two players logged in, console open. */
export async function session(title, body) {
  const dataDir = await mkdtemp(join(tmpdir(), "fc-e2e-"));
  // FC_CANVAS: software WebGL so a headless canvas can draw Scenes for screenshots.
  const browser = await chromium.launch({ headless: !HEADED, ...(process.env.FC_CANVAS && { args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] }) });
  let server;
  let failed = false;
  const startServer = async () => {
    server = spawn(process.execPath, [join(ROOT, "packages/gm-server/dist/main.js"), "--dev", "--data-dir", dataDir, "--game", "e2e", "--port", String(PORT)], { stdio: ["ignore", "pipe", "pipe"] });
    server.stderr.on("data", (d) => process.stderr.write(`  [gm-server] ${d}`));
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("GM server did not start")), 20000);
      server.stdout.on("data", (d) => {
        if (String(d).includes(String(PORT))) {
          clearTimeout(timer);
          resolve();
        }
      });
      server.once("exit", (code) => reject(new Error(`GM server exited (${String(code)}); is port ${String(PORT)} free?`)));
    });
  };
  const login = async (userName) => {
    const ctx = await browser.newContext({ viewport: { width: 1400, height: 950 } });
    ctx.on("page", (p) => p.on("dialog", (d) => d.accept()));
    // FC_CANVAS=<user> leaves that user's canvas on, for screenshots of Scenes.
    if (process.env.FC_CANVAS !== userName) await ctx.addInitScript(() => localStorage.setItem("core.noCanvas", "true"));
    else await ctx.addInitScript(() => localStorage.setItem("core.noCanvas", "false"));
    const page = await ctx.newPage();
    page.on("pageerror", (e) => log(`  [page error: ${userName}] ${e.message}`));
    await page.goto(`${FOUNDRY}/join`);
    const value = await page.locator("#join-username option", { hasText: userName }).first().getAttribute("value");
    if (!value) throw new Error(`no Foundry user named ${userName}`);
    await page.selectOption("#join-username", value);
    await page.click("#join-game-form button[name=join]");
    await page.waitForFunction(() => globalThis.game?.ready === true, null, { timeout: 90000 });
    return { ctx, page, id: value };
  };
  log(`--- ${title} ---`);
  try {
    await step("GM server starts with a fresh game", startServer);
    const gm = await step(`${GM_NAME} logs in`, () => login(GM_NAME));
    const p2 = await step(`${P2_NAME} logs in`, () => login(P2_NAME));
    const p3 = await step(`${P3_NAME} logs in`, () => login(P3_NAME));
    const popup = await step("GM opens the console", async () => {
      const popupP = gm.ctx.waitForEvent("page");
      await gm.page.locator("body").click({ position: { x: 5, y: 5 } }).catch(() => {});
      await gm.page.keyboard.press("Control+Shift+F");
      const p = await popupP;
      p.on("pageerror", (e) => log(`  [console error] ${e.message}`));
      await p.waitForFunction(() => document.querySelector("#vtt-status")?.textContent.startsWith("Connected"), null, { timeout: 15000 });
      await p.waitForFunction(() => document.querySelector("#server-status")?.textContent.includes("connected"));
      return p;
    });
    await body({ gm, p2, p3, popup });
    log(`${title.toUpperCase()} PASSED`);
  } catch {
    failed = true;
    log(`${title.toUpperCase()} FAILED`);
  } finally {
    await browser.close();
    if (server && server.exitCode === null) {
      await new Promise((resolve) => {
        server.removeAllListeners("exit");
        server.once("exit", resolve);
        server.kill("SIGKILL");
      });
    }
    await rm(dataDir, { recursive: true, force: true });
  }
  return !failed;
}

/** Players' chat cards from friend-computer, as text. */
export const cards = (page) =>
  page.evaluate(() => game.messages.filter((m) => m.visible && m.flags?.["friend-computer"]).map((m) => m.content.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim()));

export async function selectStartingWith(select, prefix) {
  const value = await select.evaluate((el, p) => [...el.options].find((o) => o.text.startsWith(p))?.value, prefix);
  if (value === undefined) throw new Error(`no option starting with ${prefix}`);
  await select.selectOption(value);
}

/** Click a feed idea by its button text and wait for the feed to change. */
export async function followIdea(popup, buttonText) {
  const button = popup.locator("#feed .ideas li.idea button.primary", { hasText: buttonText }).first();
  await button.waitFor({ timeout: 15000 });
  const label = await button.innerText();
  const before = await popup.locator("#feed").innerText();
  await button.click();
  await popup.waitForFunction((b) => document.querySelector("#feed")?.innerText !== b, before, { timeout: 15000 });
  return label;
}

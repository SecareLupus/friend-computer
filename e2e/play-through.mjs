// Scripted M1 play-through against a real local Foundry (task 16). Not run in CI: the
// Foundry server is licensed. See "Play-through test" in README.md for the world it expects.
//
//   npm run e2e
//
// It starts its own GM server (fresh game in a temp dir, port 47321), logs in a GM and two
// players with Playwright, and plays: guided creation with the Skill draft, an open
// negotiated roll, a secret roll with a blind Moxie spend, combat with armour, a death and
// the next clone, an accusation, and a GM server crash mid-roll. Secrets are checked
// against every Foundry document on the other player's client throughout.
import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const FOUNDRY = process.env.FC_FOUNDRY_URL ?? "http://localhost:30000";
const GM_NAME = process.env.FC_GM ?? "Gamemaster";
const [P2_NAME, P3_NAME] = (process.env.FC_PLAYERS ?? "Player2,Player3").split(",");
const PORT = 47321; // the Foundry system's default console URL
const HEADED = process.env.FC_HEADED === "1";
const ROOT = fileURLToPath(new URL("..", import.meta.url));
const RUN = `run${Date.now().toString(36)}`; // unique text, so leak checks can't match old runs

let failed = false;
const log = (...a) => console.log(...a);
async function step(name, fn) {
  try {
    const r = await fn();
    const detail = typeof r === "string" ? r : Array.isArray(r) ? JSON.stringify(r) : undefined; // skip pages and contexts
    log(`✅ ${name}${detail !== undefined ? ` — ${detail}` : ""}`);
    return r;
  } catch (e) {
    log(`❌ ${name} — ${String(e).split("\n")[0]}`);
    throw e;
  }
}

// --- GM server ------------------------------------------------------------------------------
const dataDir = await mkdtemp(join(tmpdir(), "fc-e2e-"));
let server;
async function startServer() {
  server = spawn(process.execPath, [join(ROOT, "packages/gm-server/dist/main.js"), "--dev", "--data-dir", dataDir, "--game", "e2e", "--port", String(PORT)], {
    stdio: ["ignore", "pipe", "pipe"],
  });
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
}
const crashServer = () =>
  new Promise((resolve) => {
    server.removeAllListeners("exit");
    server.once("exit", resolve);
    server.kill("SIGKILL");
  });

// --- Browsers -------------------------------------------------------------------------------
const browser = await chromium.launch({ headless: !HEADED });
async function login(userName) {
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 950 } });
  ctx.on("page", (p) => p.on("dialog", (d) => d.accept()));
  await ctx.addInitScript(() => localStorage.setItem("core.noCanvas", "true")); // no WebGL needed
  const page = await ctx.newPage();
  page.on("pageerror", (e) => log(`  [page error: ${userName}] ${e.message}`));
  await page.goto(`${FOUNDRY}/join`);
  const value = await page.locator("#join-username option", { hasText: userName }).first().getAttribute("value");
  if (!value) throw new Error(`no Foundry user named ${userName}`);
  await page.selectOption("#join-username", value);
  await page.click("#join-game-form button[name=join]");
  await page.waitForFunction(() => globalThis.game?.ready === true, null, { timeout: 90000 });
  return { ctx, page, id: value };
}
const docs = (page) => page.evaluate(() => JSON.stringify([...game.messages].map((m) => m.toObject())) + JSON.stringify([...game.actors].map((a) => a.toObject())));
const chat = (page) =>
  page.evaluate(() => game.messages.filter((m) => m.visible && m.flags?.["friend-computer"]).map((m) => m.content.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim()));
async function noLeak(page, who, secrets) {
  const all = await docs(page);
  for (const s of secrets) if (all.includes(s)) throw new Error(`"${s}" reached ${who}'s Foundry documents`);
}
async function selectStartingWith(select, prefix) {
  const value = await select.evaluate((el, p) => [...el.options].find((o) => o.text.startsWith(p))?.value, prefix);
  if (value === undefined) throw new Error(`no option starting with ${prefix}`);
  await select.selectOption(value);
}

try {
  await step("GM server starts with a fresh game", startServer);
  const gm = await step(`${GM_NAME} logs in`, () => login(GM_NAME));
  const p2 = await step(`${P2_NAME} logs in`, () => login(P2_NAME));
  const p3 = await step(`${P3_NAME} logs in`, () => login(P3_NAME));
  const popup = await step("GM opens the console (Ctrl+Shift+F)", async () => {
    const popupP = gm.ctx.waitForEvent("page");
    await gm.page.locator("body").click({ position: { x: 5, y: 5 } }).catch(() => {});
    await gm.page.keyboard.press("Control+Shift+F");
    const p = await popupP;
    p.on("pageerror", (e) => log(`  [console error] ${e.message}`));
    await p.waitForFunction(() => document.querySelector("#vtt-status")?.textContent.startsWith("Connected"), null, { timeout: 15000 });
    await p.waitForFunction(() => document.querySelector("#server-status")?.textContent.includes("connected"));
    return p;
  });
  const status = (name) => popup.locator("#characters li", { hasText: `${name}-R-` }).locator(".meta").first().innerText();

  // --- Guided creation ------------------------------------------------------------------------
  await step("GM starts creation with the Skill draft for both players", async () => {
    await popup.waitForFunction((n) => document.querySelector("#creation")?.textContent.includes(n), P3_NAME, { timeout: 10000 });
    for (const box of await popup.locator("#creation input[type=checkbox]").all()) await box.check();
    await popup.locator("#creation select").first().selectOption("draft");
    await popup.locator("#creation button", { hasText: "Start creation" }).click();
    await popup.waitForSelector("#creation ol.seats");
    await p2.page.locator(".fc-roll-panel .fc-creation").waitFor({ timeout: 10000 }); // panel opens itself
    await p3.page.locator(".fc-roll-panel .fc-creation").waitFor({ timeout: 10000 });
    return await popup.locator("#creation > div > p").first().innerText();
  });
  async function details(p, name, group, society, power) {
    const form = p.page.locator(".fc-roll-panel .fc-creation-details");
    const want = { cname: name, violenceButton: "being shushed", treasonButton: `unattended paperwork ${RUN}` };
    const picks = { serviceGroupId: group, societyId: society, powerId: power };
    // A live update can replace the form between Playwright's actions; re-check before saving.
    for (let attempt = 0; attempt < 5; attempt++) {
      for (const [k, v] of Object.entries(want)) if ((await form.locator(`[name=${k}]`).inputValue()) !== v) await form.locator(`[name=${k}]`).fill(v);
      for (const [k, v] of Object.entries(picks)) if ((await form.locator(`[name=${k}]`).inputValue()) !== v) await form.locator(`[name=${k}]`).selectOption(v);
      const ok = await form.evaluate((el, all) => Object.entries(all).every(([k, v]) => el.querySelector(`[name=${k}]`)?.value === v), { ...want, ...picks });
      if (ok) break;
    }
    await form.locator("button[data-action=fcCreationDetails]").click();
  }
  await step("players fill in names, groups, secret societies and powers", async () => {
    await details(p2, "Ann", "armedForces", "purge", "pyrokinesis");
    await details(p3, "Ben", "plc", "communists", "telepathy");
    await popup.waitForFunction(() => (document.querySelector("#creation")?.textContent.match(/Still needs: Skills/g) ?? []).length === 2, null, { timeout: 10000 });
  });
  await step("secret picks never reach the other player", async () => {
    await noLeak(p3.page, P3_NAME, ["PURGE", "purge", "Pyrokinesis"]);
    // Ben's own selects list every society and power; only his own choices may be selected.
    const selected = await p3.page.locator(".fc-roll-panel select option:checked").evaluateAll((os) => os.map((o) => o.value));
    if (selected.includes("purge") || selected.includes("pyrokinesis")) throw new Error("Ann's secret picks in Ben's panel");
    if (!selected.includes("communists")) throw new Error(`Ben's own picks missing: ${selected.join(", ")}`);
  });
  await step("ten draft picks, each made by the player whose turn it is", async () => {
    const statusText = () => popup.locator("#creation > div > p").first().innerText();
    for (let i = 0; i < 10; i++) {
      const before = await statusText();
      const pickerName = before.match(/: (.+) picks\./)?.[1];
      const who = pickerName === P2_NAME ? p2 : pickerName === P3_NAME ? p3 : undefined;
      if (!who) throw new Error(`console doesn't say who picks: ${before}`);
      const button = who.page.locator(".fc-roll-panel button[data-action=fcDraft]");
      await button.waitFor({ timeout: 10000 });
      const chatBefore = (await chat(gm.page)).length;
      await button.click();
      await gm.page.waitForFunction((n) => game.messages.filter((m) => m.flags?.["friend-computer"]).length > n, chatBefore, { timeout: 10000 });
      await popup.waitForFunction((b) => document.querySelector("#creation > div > p")?.textContent !== b, before, { timeout: 10000 });
      const other = who === p2 ? p3 : p2;
      const next = await statusText();
      // Once the other player's view has caught up, they are offered a pick only on their turn.
      if (!next.includes(`${who === p2 ? P3_NAME : P2_NAME} picks`) && !next.includes("complete")) {
        await other.page.waitForTimeout(500);
        if (await other.page.locator(".fc-roll-panel button[data-action=fcDraft]").isVisible()) throw new Error("a player was offered a pick out of turn");
      }
    }
    await popup.waitForFunction(() => document.querySelector("#creation")?.textContent.includes("Skill draft complete"));
    return (await chat(p3.page)).filter((t) => t.includes("Skill draft")).slice(-2);
  });
  await step("GM finishes; both Troubleshooters exist with derived Stats and the starting gear", async () => {
    await popup.locator("#creation button", { hasText: "Finish" }).click();
    await popup.waitForFunction(() => document.querySelectorAll("#characters li strong").length >= 2, null, { timeout: 10000 });
    await p3.page.waitForFunction(() => [...game.actors].filter((a) => a.system.characterId).length === 2, null, { timeout: 10000 });
    return await popup.locator("#characters li .meta").allTextContents();
  });
  await step(`${P2_NAME}'s sheet shows her secret side; ${P3_NAME}'s documents don't`, async () => {
    await p2.page.evaluate(async () => {
      await game.actors.find((a) => a.name.startsWith("Ann")).sheet.render(true);
    });
    await p2.page.waitForSelector(".fc-secret", { timeout: 10000 });
    const text = await p2.page.locator(".fc-sheet").first().innerText();
    if (!text.includes("PURGE") || !text.includes("Laser Pistol")) throw new Error(`sheet incomplete: ${text.slice(0, 200)}`);
    await noLeak(p3.page, P3_NAME, ["PURGE", "Pyrokinesis"]);
    await noLeak(p2.page, P2_NAME, ["Communists", "Telepathy"]);
  });

  // --- Open negotiated roll ----------------------------------------------------------------------
  async function request({ who, action, stat, skill, target, secret = false, hidden = false, difficulty = 2, effect }) {
    const f = popup.locator("#request form");
    await selectStartingWith(f.locator("[name=characterId]"), `${who}-R-`);
    await f.locator("[name=action]").fill(action);
    await f.locator("[name=stat]").selectOption(stat);
    await f.locator("[name=skill]").selectOption(skill);
    if (target) await selectStartingWith(f.locator("[name=targetId]"), `${target}-R-`);
    else await f.locator("[name=targetId]").selectOption("");
    if (effect) await f.locator("[name=effect]").selectOption(effect);
    await f.locator("[name=difficulty]").fill(String(difficulty));
    await f.locator("[name=secret]").setChecked(secret);
    await f.locator("[name=difficultyHidden]").setChecked(hidden);
    await f.locator("button[type=submit]").click();
    await popup.waitForSelector("#rolls li.phase-requested");
  }
  await step("open roll: Ann counters with Chutzpah + Intimidate; GM accepts; she rolls", async () => {
    await request({ who: "Ann", action: `Convince Ben to hand over his laser ${RUN}`, stat: "brains", skill: "psychology" });
    const panel = p2.page.locator(".fc-roll-panel");
    await panel.locator("button[data-action=fcAccept]").waitFor({ timeout: 10000 });
    await panel.locator("details summary", { hasText: "Argue for a different roll" }).click();
    await panel.locator("[name=stat]").selectOption("chutzpah");
    await panel.locator("[name=skill]").selectOption("intimidate");
    await panel.locator("[name=reason]").fill("I loom");
    await panel.locator("button[data-action=fcCounter]").click();
    await popup.waitForSelector("#rolls li.phase-countered");
    await popup.locator("#rolls li button.primary").click();
    await popup.waitForSelector("#rolls li.phase-agreed");
    await panel.locator("button[data-action=fcRoll]").waitFor({ timeout: 10000 });
    await panel.locator("button[data-action=fcRoll]").click();
    await popup.waitForSelector("#rolls li.phase-moxie");
    await panel.locator("button[data-action=fcPass]").click();
    await popup.waitForFunction(() => document.querySelector("#rolls li")?.textContent.includes("open to anyone"));
    await popup.locator("#rolls li button.primary").click();
    await popup.waitForSelector("#rolls-empty:not([hidden])");
    await p3.page.waitForFunction((r) => game.messages.contents.some((m) => m.content.includes(r) && m.content.includes("net success")), RUN, { timeout: 10000 });
    return (await chat(p3.page)).at(-1);
  });

  // --- Secret roll, blind spend, GM server crash mid-roll ----------------------------------------------
  await step("secret roll for Ben (hidden DIFF): GM says it seemed to fail; Ben spends blind", async () => {
    await request({ who: "Ben", action: `Sneak past the docbot ${RUN}-secret`, stat: "chutzpah", skill: "stealth", secret: true, hidden: true });
    const panel = p3.page.locator(".fc-roll-panel");
    await panel.locator("button[data-action=fcAccept]").waitFor({ timeout: 10000 });
    await panel.locator("button[data-action=fcAccept]").click();
    await panel.locator("button[data-action=fcRoll]").waitFor({ timeout: 10000 });
    await panel.locator("button[data-action=fcRoll]").click();
    await popup.waitForSelector("#rolls li.phase-awaitingOutcome");
    await popup.locator("#rolls li button", { hasText: "They think it failed" }).click();
    await panel.locator("button[data-action=fcMoxie][data-direction=help]").waitFor({ timeout: 10000 });
    const text = await panel.innerText();
    if (!text.includes("You don't see the dice") || /DIFF \d/.test(text)) throw new Error("secret dice or DIFF shown to the player");
    await panel.locator("[name=count]").fill("1");
    await panel.locator("button[data-action=fcMoxie][data-direction=help]").click();
    await popup.waitForFunction(() => document.querySelector("#rolls li")?.textContent.includes("spent 1 Moxie (help)"), null, { timeout: 10000 });
    await noLeak(p2.page, P2_NAME, [`${RUN}-secret`]);
  });
  await step("GM server crashes (SIGKILL) and restarts; the console reconnects; the roll survives", async () => {
    await crashServer();
    await startServer();
    await popup.waitForFunction(() => document.querySelector("#server-status")?.textContent === "GM server: connected.", null, { timeout: 30000 });
    await popup.waitForSelector("#rolls li.phase-moxie", { timeout: 10000 });
    await popup.locator("#rolls li button.primary").click();
    await popup.waitForSelector("#rolls-empty:not([hidden])");
  });
  await step(`${P2_NAME} reloads Foundry; her secret side comes back from the GM`, async () => {
    await p2.page.reload();
    await p2.page.waitForFunction(() => globalThis.game?.ready === true, null, { timeout: 90000 });
    await p2.page.evaluate(async () => {
      await game.actors.find((a) => a.name.startsWith("Ann")).sheet.render(true);
    });
    await p2.page.waitForSelector(".fc-secret", { timeout: 15000 });
  });
  await step("the GM console reloads and loses nothing", async () => {
    await popup.reload();
    await popup.waitForFunction(() => document.querySelector("#server-status")?.textContent.includes("connected"), null, { timeout: 15000 });
    await popup.waitForFunction(() => document.querySelectorAll("#characters li strong").length >= 2, null, { timeout: 10000 });
    return await popup.locator("#characters li .meta").allTextContents();
  });

  // --- Combat, armour, death and the next clone --------------------------------------------------
  await step("combat: Ann shoots Ben; armour comes from his reflec", async () => {
    await popup.locator("#combat textarea").fill("Docbot | red");
    await popup.locator("#combat button", { hasText: "Start combat" }).click();
    await popup.waitForSelector("#combat ol.initiative");
    await request({ who: "Ann", action: `Shoot Ben ${RUN}`, stat: "violence", skill: "guns", target: "Ben", effect: "attack", difficulty: 1 });
    const panel = p2.page.locator(".fc-roll-panel");
    await panel.locator("button[data-action=fcAccept]").waitFor({ timeout: 15000 });
    await panel.locator("button[data-action=fcAccept]").click();
    await panel.locator("button[data-action=fcRoll]").waitFor({ timeout: 10000 });
    await panel.locator("[name=gear]").first().check();
    await panel.locator("button[data-action=fcRoll]").click();
    await popup.waitForSelector("#rolls li.phase-moxie");
    const card = await popup.locator("#rolls").evaluate((e) => e.textContent);
    if (!card.includes("armour 1 (from gear)")) throw new Error(`armour not worked out: ${card}`);
    await panel.locator("button[data-action=fcPass]").click();
    await p3.page.locator(".fc-roll-panel button[data-action=fcPass]").waitFor({ timeout: 10000 });
    await p3.page.locator(".fc-roll-panel button[data-action=fcPass]").click();
    await popup.waitForFunction(() => document.querySelector("#rolls li")?.textContent.includes("open to anyone"));
    await popup.locator("#rolls li button.primary").click();
    await popup.waitForSelector("#rolls-empty:not([hidden])");
    return `${card.match(/NODE \d+: \d+ → [^)]+\)/)?.[0] ?? "?"} → Ben: ${await status("Ben")}`;
  });
  await step("Ben dies and is decanted as clone #2", async () => {
    const li = popup.locator("#characters li", { hasText: "Ben-R-" }).first();
    const details = li.locator("details.controls");
    if (!(await details.evaluate((d) => d.open))) await details.locator("summary").click();
    await details.locator("select").first().selectOption("dead");
    await details.locator("button", { hasText: "Apply" }).click();
    await popup.locator("button", { hasText: "Decant clone #2" }).click();
    await p3.page.waitForFunction(() => game.actors.some((a) => /^Ben-R-[A-Z]{3}-2$/.test(a.name)), null, { timeout: 10000 });
    return await status("Ben");
  });
  await step("Ann accuses Ben publicly; the GM upholds it", async () => {
    const form = p2.page.locator(".fc-roll-panel details.fc-actions", { hasText: "Accuse a traitor" });
    if (!(await form.evaluate((d) => d.open))) await form.locator("summary").click();
    await form.locator("[name=charge]").fill(`Hoards Commie propaganda ${RUN}`);
    await form.locator("[name=evidence]").fill("I saw the pamphlets");
    await form.locator("button[data-action=fcAccuse]").click();
    await popup.waitForSelector("#requests li");
    await popup.locator("#requests li button", { hasText: "Uphold" }).click();
    await p3.page.waitForFunction(() => game.messages.contents.some((m) => m.content.includes("Treason Star awarded")), null, { timeout: 10000 });
    await popup.locator("#combat button", { hasText: "End combat" }).click();
    return await status("Ben");
  });
  // --- Runs (M2 Phase A) -------------------------------------------------------------------------
  await step("GM moves to Debriefing; the phase is announced in chat", async () => {
    await popup.locator("#run .phases button", { hasText: "Debriefing" }).click();
    await p3.page.waitForFunction(() => game.messages.contents.some((m) => m.content.includes("Debriefing")), null, { timeout: 10000 });
  });
  await step("random duties and a random GM-controlled Troubleshooter", async () => {
    await popup.locator("#run button", { hasText: "Hand out duties at random" }).click();
    await popup.waitForFunction(() => !document.querySelector("#run")?.textContent.includes("No duties assigned"), null, { timeout: 10000 });
    await popup.locator("#run button", { hasText: "Random GM-controlled Troubleshooter" }).click();
    await popup.waitForFunction(() => document.querySelectorAll("#characters li strong").length >= 3, null, { timeout: 10000 });
    return await popup.locator("#run .actions .meta").first().innerText();
  });
  await step("the next mission: fresh clones, Ben is clone #1 again, flags cleared", async () => {
    await popup.locator("#run button", { hasText: "Start the next mission" }).click(); // confirm() is auto-accepted
    await popup.waitForFunction(() => document.querySelector("#run")?.textContent.includes("Mission 2"), null, { timeout: 10000 });
    await p3.page.waitForFunction(() => game.actors.some((a) => /^Ben-R-[A-Z]{3}-1$/.test(a.name)), null, { timeout: 10000 });
    const ben = await status("Ben");
    if (!ben.includes("clones left 5") || !ben.includes("0★")) throw new Error(`not reset: ${ben}`);
    return ben;
  });
  // --- Sectors (M2 Phase B) ----------------------------------------------------------------------
  const playerScene = (page) =>
    page.evaluate(() => {
      const s = game.scenes.find((x) => x.getFlag("friend-computer", "map"));
      return s && { key: s.getFlag("friend-computer", "map"), active: s.active, walls: s.walls.size, drawings: s.drawings.size, texts: s.drawings.map((d) => d.text ?? "").join("|") };
    });
  await step("GM clears scenes left by earlier runs", async () => {
    await gm.page.evaluate(async () => {
      const old = game.scenes.filter((s) => s.getFlag("friend-computer", "map")).map((s) => s.id);
      if (old.length) await Scene.deleteDocuments(old);
    });
  });
  await step("GM generates a sector; Foundry gets an active Scene of the first floor with walls and doors", async () => {
    await popup.locator("#sector button", { hasText: "Generate a sector" }).click();
    await popup.waitForSelector("#sector svg.floor .room", { timeout: 15000 });
    await p2.page.waitForFunction(() => game.scenes.some((s) => s.getFlag("friend-computer", "map") && s.active && s.walls.size > 0), null, { timeout: 20000 });
    const scene = await playerScene(p2.page);
    const doors = await p2.page.evaluate(() => game.scenes.find((s) => s.active).walls.filter((w) => w.door > 0).length);
    if (doors === 0) throw new Error("no doors");
    return `${scene.key}: ${scene.walls} walls (${doors} doors), ${scene.drawings} drawings`;
  });
  await step("no unrevealed secret reaches a player's Scene", async () => {
    const secretNames = await popup.locator("#sector svg.floor g.room.secret text").allTextContents();
    const secretDoors = await popup.locator("#sector svg.floor line.door.secret").count();
    const scene = await playerScene(p3.page);
    for (const n of secretNames) if (scene.texts.includes(n.trim())) throw new Error(`secret room ${n} leaked`);
    const playerSecretDoors = await p3.page.evaluate(() => game.scenes.find((s) => s.active).walls.filter((w) => w.door === 2).length);
    if (playerSecretDoors > 0) throw new Error("secret door in the player's scene");
    return `${secretNames.length} secret rooms, ${secretDoors} secret doors hidden`;
  });
  await step("GM reveals a duct; it appears on the player's Scene", async () => {
    const before = (await playerScene(p3.page)).drawings;
    await popup.locator("#sector details summary", { hasText: "Secrets" }).click();
    await popup.locator("#sector ul.secrets li", { hasText: "Duct" }).first().locator("input").check();
    await p3.page.waitForFunction((n) => game.scenes.find((s) => s.active)?.drawings.size === n + 1, before, { timeout: 15000 });
  });
  await step("the team goes to another subsector: new Scene, announced in chat", async () => {
    const first = (await playerScene(p2.page)).key;
    await popup.locator("#sector ul.subsectors button", { hasText: "Team goes here" }).first().click();
    await p2.page.waitForFunction((k) => { const s = game.scenes.find((x) => x.active); return s && s.getFlag("friend-computer", "map") !== k && s.walls.size > 0; }, first, { timeout: 20000 });
    await p3.page.waitForFunction(() => game.messages.contents.some((m) => m.content.includes("Subsector")), null, { timeout: 10000 });
    return await p2.page.evaluate(() => game.scenes.find((s) => s.active).name);
  });
  // --- GM assist feed (M3 Phase A) ---------------------------------------------------------------
  await step("the feed: the team's next floors are prepared as obligations; 'Looks good' clears one", async () => {
    const obligations = popup.locator("#feed li.obligation");
    // Prepared floors are the team's unvisited next stops; a dead-end subsector has none, so move on until one has.
    for (let i = 0; i < 6 && !(await obligations.first().isVisible().catch(() => false)); i++) {
      await popup.waitForTimeout(1500);
      if (await obligations.first().isVisible().catch(() => false)) break;
      const go = popup.locator("#sector ul.subsectors li button", { hasText: "Team goes here" }).nth(i % 2);
      if ((await go.count()) === 0) break;
      await go.click();
    }
    await obligations.first().waitFor({ timeout: 10000 });
    const before = await obligations.count();
    const first = await obligations.first().locator("strong").innerText();
    await obligations.first().locator("button", { hasText: "Looks good" }).click();
    await popup.waitForFunction((n) => document.querySelectorAll("#feed li.obligation").length === n - 1, before, { timeout: 10000 });
    return `${String(before)} prepared; confirmed "${first}"`;
  });
  await step("the feed: pinning Sector to Quiet stops preparing floors; state reports are all reachable", async () => {
    await popup.locator("#feed details.dial summary").click();
    await popup.locator("#feed select[aria-label='Sector assist']").selectOption("quiet");
    await popup.waitForFunction(() => document.querySelector("#feed details.dial summary")?.textContent.includes("Sector Quiet"), null, { timeout: 10000 });
    await popup.locator("#feed select[aria-label='Sector assist']").selectOption("");
    const reports = await popup.locator("#feed .reports details li").allTextContents();
    if (!reports.some((r) => r.includes("Moxie")) || !reports.some((r) => r.includes("NPCs made"))) throw new Error(`reports missing: ${reports.join(" | ")}`);
    return `${String(reports.length)} reports; topline: ${(await popup.locator("#feed .topline li").allTextContents()).join(" | ") || "nothing urgent"}`;
  });
  // --- Triggers and rulings (M3 Phase B) ---------------------------------------------------------
  const gmTroubleshooter = () => popup.locator("#characters li").filter({ hasText: "GM-controlled" }).first();
  await step("IntSec heat: the GM-controlled Troubleshooter reaches 4 flags; an IntSec event is queued as an obligation", async () => {
    const li = gmTroubleshooter();
    const name = await li.locator("strong").innerText();
    const details = li.locator("details").first();
    if (!(await details.evaluate((d) => d.open))) await details.locator("summary").click();
    for (let i = 1; i <= 5; i++) {
      await li.locator("button", { hasText: "+1" }).last().click();
      await popup.waitForFunction(([n, k]) => [...document.querySelectorAll("#characters li")].some((x) => x.textContent.includes(n) && x.textContent.includes(`${k}★`)), [name, i], { timeout: 10000 });
    }
    const card = popup.locator("#feed .obligations li.event", { hasText: "intsec heat" });
    await card.waitFor({ timeout: 10000 });
    return `${name}: ${await card.locator(".slot-head strong").innerText()}`;
  });
  await step("a hopeless roll: Suggest gives even odds; The Computer's die queues a correction; the failure offers the consequence table", async () => {
    const name = await gmTroubleshooter().locator("strong").innerText();
    const f = popup.locator("#request form");
    await selectStartingWith(f.locator("[name=characterId]"), name.split("-R-")[0] + "-R-");
    await f.locator("[name=stat]").selectOption("brains");
    await f.locator("[name=skill]").selectOption("stealth");
    await f.locator("button", { hasText: "Suggest" }).click();
    const suggestedDiff = await f.locator("[name=difficulty]").inputValue();
    await request({ who: name.split("-R-")[0], action: `Sneak past the whole of IntSec ${RUN}`, stat: "brains", skill: "stealth", difficulty: 10 });
    const card = popup.locator("#rolls li.phase-requested").first();
    await card.locator("button", { hasText: "Accept for them" }).click();
    await popup.locator("#rolls li button", { hasText: /^Roll$/ }).first().click();
    await popup.locator("#rolls li button", { hasText: "Close Moxie & resolve" }).first().click();
    // Most Wanted: attention on any face, so a correction is prepared.
    const correction = popup.locator("#feed .obligations li.event", { hasText: "computer attention" });
    await correction.waitFor({ timeout: 10000 });
    const table = popup.locator("#consequences details", { hasText: "Sneak past" }).first();
    await table.waitFor({ timeout: 10000 });
    const before = await status(name.split("-R-")[0]);
    await table.locator("tr", { hasText: "An XP fine of 50" }).locator("button", { hasText: "Apply" }).click();
    await popup.waitForFunction((b) => ![...document.querySelectorAll("#characters li .meta")].some((m) => m.textContent === b), before, { timeout: 10000 });
    const after = await status(name.split("-R-")[0]);
    const summary = await table.locator("summary").innerText();
    // Run the prepared correction: it posts like any event.
    const cardsBefore = await p2.page.evaluate(() => game.messages.contents.filter((m) => m.content.includes("fc-event")).length);
    await correction.locator("button", { hasText: "Run it" }).click();
    await p2.page.waitForFunction((n) => game.messages.contents.filter((m) => m.content.includes("fc-event")).length > n, cardsBefore, { timeout: 10000 });
    return `Suggest → DIFF ${suggestedDiff}; ${summary}; ${before} → ${after}`;
  });
  await step("the oracle answers the GM, and only the GM", async () => {
    await popup.locator("#oracle input[aria-label='Oracle question']").fill(`Is the door locked? ${RUN}`);
    await popup.locator("#oracle select[aria-label='Likelihood']").selectOption("likely");
    await popup.locator("#oracle button", { hasText: "Ask" }).click();
    const answer = popup.locator("#oracle ol li", { hasText: RUN }).first();
    await answer.waitFor({ timeout: 10000 });
    const p2Text = await p2.page.evaluate(() => document.body.innerText + JSON.stringify([...game.messages].map((m) => m.content)));
    if (p2Text.includes(`Is the door locked? ${RUN}`)) throw new Error("the oracle reached a player");
    return await answer.innerText();
  });
  await step("full scale: a 3,000-citizen sector; Foundry gets one Scene with the first blocks in place", async () => {
    await popup.locator("#sector select[aria-label='Map size']").selectOption("full");
    await popup.locator("#sector input[aria-label='Citizens']").fill("3000");
    await popup.locator("#sector input[aria-label='Citizens']").dispatchEvent("change");
    await popup.locator("#sector button", { hasText: "New sector" }).click();
    await popup.waitForSelector("#sector svg.sector .chunk.current", { timeout: 15000 });
    await p2.page.waitForFunction(() => { const s = game.scenes.find((x) => x.active); return s && String(s.getFlag("friend-computer", "map")).endsWith("/full") && s.walls.size > 0; }, null, { timeout: 30000 });
    const parts = await p2.page.evaluate(() => Object.keys(game.scenes.find((x) => x.active).getFlag("friend-computer", "parts") ?? {}).length);
    const generated = await popup.locator("#sector svg.sector .chunk:not(.pending)").count();
    if (parts !== generated) throw new Error(`scene has ${parts} blocks, console ${generated}`);
    return `${parts} blocks in the Scene`;
  });
  await step("full scale: the team moves to a far block; only new blocks are added to the same Scene", async () => {
    const before = await p2.page.evaluate(() => { const s = game.scenes.find((x) => x.active); return { id: s.id, parts: Object.keys(s.getFlag("friend-computer", "parts") ?? {}).length }; });
    await popup.locator("#sector svg.sector .chunk.pending").first().dispatchEvent("click");
    await p2.page.waitForFunction((b) => { const s = game.scenes.find((x) => x.active); return s.id === b.id && Object.keys(s.getFlag("friend-computer", "parts") ?? {}).length > b.parts; }, before, { timeout: 30000 });
    const after = await p2.page.evaluate(() => Object.keys(game.scenes.find((x) => x.active).getFlag("friend-computer", "parts") ?? {}).length);
    return `${before.parts} → ${after} blocks`;
  });
  // --- Missions (M2 Phase C) ---------------------------------------------------------------------
  await step("GM generates a mission; every section and each Troubleshooter's objective is a slot", async () => {
    await popup.locator("#mission button", { hasText: "Generate a mission" }).click();
    // 11 sections, 2 team objectives, then each Troubleshooter's public and secret objectives.
    await popup.waitForFunction(() => document.querySelectorAll("#mission li.slot").length >= 20, null, { timeout: 15000 });
    return `${await popup.locator("#mission li.slot").count()} slots`;
  });
  await step("GM locks one slot, re-rolls everything else, then picks a complication from three", async () => {
    const mission = popup.locator("#mission li.slot", { hasText: "Mission" }).filter({ hasNotText: "Mission name" }).first();
    const kept = await mission.locator("textarea").inputValue();
    await mission.locator("button", { hasText: "Lock" }).click();
    await popup.waitForSelector("#mission li.slot.locked", { timeout: 10000 });
    await popup.locator("#mission button", { hasText: "Re-roll everything not locked" }).click();
    await popup.waitForTimeout(500);
    const after = await popup.locator("#mission li.slot.locked textarea").inputValue();
    if (after !== kept) throw new Error("locked slot changed");
    const comp = popup.locator("#mission li.slot", { hasText: "Complication" }).first();
    await comp.locator("button", { hasText: "Pick from 3" }).click();
    await popup.waitForSelector("#mission ol.options li", { timeout: 10000 });
    const choice = (await popup.locator("#mission ol.options li").nth(1).innerText()).replace(/^Use\s*/, "").trim();
    await popup.locator("#mission ol.options li").nth(1).locator("button").click();
    await popup.waitForFunction((c) => [...document.querySelectorAll("#mission li.slot textarea")].some((t) => t.value === c), choice, { timeout: 10000 });
  });
  await step("GM issues it: briefing and public objectives in chat; Ben gets only a bait note, privately", async () => {
    const value = (title) => popup.locator("#mission li.slot", { hasText: title }).first().locator("textarea").inputValue();
    const complication = await value("Complication");
    const benSecret = await value("Personal: Ben");
    const benBait = await value("Bait (Personal): Ben");
    const benOrders = await value("Orders: Ben");
    const cardsBefore = await p2.page.evaluate(() => game.messages.contents.filter((m) => m.content.includes("fc-briefing")).length);
    await popup.locator("#mission button", { hasText: "Issue to players" }).click();
    await p2.page.waitForFunction((n) => game.messages.contents.filter((m) => m.content.includes("fc-briefing")).length > n, cardsBefore, { timeout: 10000 });
    const card = await p2.page.evaluate(() => {
      const div = document.createElement("div");
      div.innerHTML = game.messages.contents.filter((m) => m.content.includes("fc-briefing")).at(-1).content;
      return div.textContent;
    });
    if (card.includes(complication.slice(0, 30))) throw new Error("GM-only complication in the briefing");
    if (!card.includes("Team objectives") || !card.includes(benOrders.slice(0, 20))) throw new Error(`public objectives missing from the briefing: ${card}`);
    // Ben's public orders are on his public sheet, visible to Player2 too.
    await p2.page.waitForFunction((t) => game.actors.some((a) => a.system.json?.includes(t)), benOrders.slice(0, 20), { timeout: 10000 });
    await p3.page.waitForFunction((t) => document.body.innerText.includes(t.slice(0, 20)), benBait, { timeout: 10000 });
    const p3Text = await p3.page.evaluate(() => document.body.innerText);
    if (p3Text.includes(benSecret.slice(0, 20))) throw new Error("Ben's secret objective arrived before he took the bait");
    if (await popup.locator("#mission button", { hasText: "Issue to players" }).count()) throw new Error("issue offered twice");
    return benBait.slice(0, 70);
  });
  await step("Ben takes the bait; the GM delivers his secret objective to Player3 alone", async () => {
    const benSecret = await popup.locator("#mission li.slot", { hasText: "Personal: Ben" }).first().locator("textarea").inputValue();
    await popup.locator("#mission li.slot", { hasText: "Personal: Ben" }).first().locator("button", { hasText: "Deliver now" }).click();
    await p3.page.waitForFunction((t) => document.body.innerText.includes(t.slice(0, 20)), benSecret, { timeout: 10000 });
    const p2Text = await p2.page.evaluate(() => document.body.innerText + JSON.stringify([...game.messages].map((m) => m.content)) + JSON.stringify([...game.actors].map((a) => a.toObject())));
    if (p2Text.includes(benSecret.slice(0, 20))) throw new Error("Ben's secret objective reached Player2");
    return benSecret.slice(0, 60);
  });
  // --- Beats (M3 Phase C) ------------------------------------------------------------------------
  await step("beats: the mission came with an outline; advancing to the first leg moves the phase and makes its prepared event ready", async () => {
    const beats = popup.locator("#beats ol.beats li.beat");
    await beats.first().waitFor({ timeout: 10000 });
    const count = await beats.count();
    const titles = await beats.locator("input[aria-label$='title']").evaluateAll((els) => els.map((e) => e.value));
    const leg = titles.findIndex((t) => t.startsWith("Leg 1"));
    if (leg < 0) throw new Error(`no first leg in ${titles.join(" | ")}`);
    let phaseCards = await p2.page.evaluate(() => game.messages.contents.length);
    // Advance until the first leg is current.
    while (!(await popup.locator("#beats li.beat.current input[aria-label$='title']").inputValue()).startsWith("Leg 1")) {
      const button = popup.locator("#beats button", { hasText: /^Advance to/ });
      const label = await button.innerText();
      await button.click();
      await popup.waitForFunction((l) => !document.querySelector("#beats")?.textContent.includes(l), label, { timeout: 10000 });
    }
    await p2.page.waitForFunction((n) => game.messages.contents.length > n, phaseCards, { timeout: 10000 });
    phaseCards = await p2.page.evaluate(() => game.messages.contents.at(-1).content.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim());
    // The leg's prepared event is the drawn card, not posted.
    const drawn = await popup.locator("#events > div > ul.slots li.event .slot-head strong").first().innerText();
    // The next beat's preparation is an obligation.
    const obligation = popup.locator("#feed li.obligation[data-obligation^='beat:']");
    await obligation.waitFor({ timeout: 10000 });
    return `${String(count)} beats; phase card: "${phaseCards.slice(0, 50)}"; ready: ${drawn}; next: ${(await obligation.locator("strong").innerText()).slice(0, 50)}`;
  });
  // --- Random events (M2.5) ----------------------------------------------------------------------
  const kindsOnly = async (keep) => {
    for (const k of ["Ambient", "Obstacle", "Threat", "Opportunity", "The Computer"]) await popup.locator(`#events input[aria-label='${k}']`).setChecked(keep.includes(k));
  };
  await step("GM draws an obstacle in a hallway and runs it; both players see its line, nothing before", async () => {
    await popup.locator("#events select[aria-label='Where']").selectOption("hall");
    await kindsOnly(["Obstacle"]);
    // A beat may have made an event ready already: wait for the new draw.
    const drawnSel = "#events > div > ul.slots li.event";
    const oldId = (await popup.locator(drawnSel).count()) ? await popup.locator(drawnSel).first().getAttribute("data-event") : null;
    await popup.locator("#events button", { hasText: "Random event" }).click();
    await popup.waitForFunction(([sel, id]) => { const el = document.querySelector(sel); return el && el.getAttribute("data-event") !== id; }, [drawnSel, oldId], { timeout: 10000 });
    const card = popup.locator(drawnSel).first();
    const line = await card.locator("textarea[aria-label$=\"players' line\"]").inputValue();
    const where = await card.locator(".slot-head .meta").innerText();
    // The test world keeps chat between runs: compare event-card counts, not presence.
    const cards = (p) => p.page.evaluate(() => game.messages.contents.filter((m) => m.content.includes("fc-event")).length);
    const before = [await cards(p2), await cards(p3)];
    await popup.waitForTimeout(500);
    if ((await cards(p2)) !== before[0]) throw new Error("an event card reached players before it was run");
    await card.locator("button", { hasText: "Run it" }).click();
    for (const [i, p] of [p2, p3].entries()) {
      await p.page.waitForFunction((n) => game.messages.contents.filter((m) => m.content.includes("fc-event")).length > n, before[i], { timeout: 10000 }).catch(async (e) => {
        const err = await popup.locator("#error").innerText().catch(() => "");
        const log = await popup.locator("#log").innerText().catch(() => "");
        throw new Error(`${String(e)} | console error: ${err} | drawn line: ${line} | log tail: ${log.slice(-400)}`);
      });
      const text = await p.page.evaluate(() => {
        const div = document.createElement("div");
        div.innerHTML = game.messages.contents.filter((m) => m.content.includes("fc-event")).at(-1).content;
        return div.textContent;
      });
      if (!text.includes(line.slice(0, 25))) throw new Error(`newest event card is not this event: ${text}`);
    }
    return `${where}: ${line.slice(0, 60)}`;
  });
  await step("an event delivers Ann's pending secret objective when run: the note and the objective reach Player2 alone", async () => {
    const slot = popup.locator("#mission li.slot", { hasText: ": Ann" }).filter({ has: popup.locator("button", { hasText: "Deliver via an event" }) }).first();
    const objective = await slot.locator("textarea").inputValue();
    await slot.locator("button", { hasText: "Deliver via an event" }).click();
    const card = popup.locator("#events > div > ul.slots li.event").first();
    await card.locator(".meta", { hasText: "Running it delivers" }).waitFor({ timeout: 10000 });
    const title = (await card.locator(".slot-head strong").innerText()).slice(2);
    await card.locator("button", { hasText: "Run it" }).click();
    await p2.page.waitForFunction((t) => document.body.innerText.includes(t), title, { timeout: 10000 });
    await p2.page.waitForFunction((t) => document.body.innerText.includes(t.slice(0, 20)), objective, { timeout: 10000 });
    const p3Text = await p3.page.evaluate(() => document.body.innerText + JSON.stringify([...game.messages].map((m) => m.content)));
    if (p3Text.includes(objective.slice(0, 20))) throw new Error("Ann's objective reached Player3");
    return `${title} → ${objective.slice(0, 50)}`;
  });
  await step("a stocked event runs from its map marker", async () => {
    await kindsOnly(["Ambient", "Obstacle", "Threat", "Opportunity", "The Computer"]);
    const markers = popup.locator("#sector .event-marker:not(.ran)");
    if ((await markers.count()) === 0) await popup.locator("#events button", { hasText: "Re-stock this floor" }).click();
    await markers.first().waitFor({ timeout: 10000 });
    const id = await markers.first().getAttribute("data-event");
    await markers.first().click();
    const card = popup.locator(`#events li.event[data-event='${id}']`);
    if (!(await card.isVisible())) throw new Error("marker did not open the stocked event");
    const title = await card.locator(".slot-head strong").innerText();
    await card.locator("button", { hasText: "Run it" }).click();
    await popup.locator(`#sector .event-marker.ran[data-event='${id}']`).waitFor({ timeout: 10000 });
    return title;
  });
  await step("an event's NPC is met and joins a combat", async () => {
    await popup.locator("#events select[aria-label='Where']").selectOption("hall");
    await kindsOnly(["Obstacle", "Threat", "Opportunity", "Ambient"]);
    const prevId = (await popup.locator("#events > div > ul.slots li.event").count()) ? await popup.locator("#events > div > ul.slots li.event").first().getAttribute("data-event") : null;
    await popup.locator("#events button", { hasText: "Random event" }).click();
    await popup.waitForFunction((id) => { const el = document.querySelector("#events > div > ul.slots li.event"); return el && el.getAttribute("data-event") !== id; }, prevId, { timeout: 10000 });
    const card = popup.locator("#events > div > ul.slots li.event").first();
    for (let i = 0; i < 25 && !(await card.locator("button", { hasText: "Meet the NPC" }).count()); i++) {
      const before = await card.locator(".slot-head strong").innerText();
      await card.locator("button", { hasText: "Re-roll" }).click();
      await popup.waitForFunction((b) => document.querySelector("#events > div > ul.slots li.event .slot-head strong")?.textContent !== b, before, { timeout: 5000 }).catch(() => {});
    }
    const npcs = await popup.locator("#npcs li.npc").count();
    await card.locator("button", { hasText: "Meet the NPC" }).click();
    await popup.waitForFunction((n) => document.querySelectorAll("#npcs li.npc").length > n, npcs, { timeout: 10000 });
    const name = await popup.locator("#npcs li.npc strong").first().innerText();
    await popup.locator("#npcs li.npc button", { hasText: /combat/ }).first().click();
    await p2.page.waitForFunction((n) => document.querySelector(".fc-roll-panel")?.textContent.includes(n), name, { timeout: 10000 });
    await popup.locator("#combat button", { hasText: "End combat" }).click();
    await popup.locator("#combat button", { hasText: "End combat" }).waitFor({ state: "detached", timeout: 10000 });
    await popup.locator("#npcs li.npc button", { hasText: "Start combat with them" }).first().waitFor({ timeout: 10000 });
    return `${await card.locator(".slot-head strong").innerText()} → ${name}`;
  });
  // --- NPCs and debriefing (M2 Phase D) ----------------------------------------------------------
  await step("GM makes a Somebody met in a room of the team's floor; they start a combat the players see", async () => {
    const room = popup.locator("#npcs select[aria-label='Room']");
    const roomName = await room.locator("option").nth(1).innerText();
    await room.selectOption({ index: 1 });
    await popup.locator("#npcs select[aria-label='NPC kind']").selectOption("somebody");
    const npcsBefore = await popup.locator("#npcs li.npc").count();
    await popup.locator("#npcs button", { hasText: "Generate an NPC" }).click();
    await popup.waitForFunction((n) => document.querySelectorAll("#npcs li.npc").length > n, npcsBefore, { timeout: 10000 });
    const name = await popup.locator("#npcs li.npc strong").first().innerText();
    const role = await popup.locator("#npcs li.npc .slot-head .meta").first().innerText();
    await popup.locator("#npcs li.npc button", { hasText: /combat/ }).first().click();
    await p2.page.waitForFunction((n) => document.querySelector(".fc-roll-panel")?.textContent.includes(n), name, { timeout: 10000 });
    await popup.locator("#combat button", { hasText: "End combat" }).click();
    return `${name} (${role}) in the ${roomName}`;
  });
  await step("debriefing: both players vote, each for the other; the GM sees the tally", async () => {
    await popup.locator("#run .phases button", { hasText: "Debriefing" }).click();
    for (const [player, who] of [[p2, "Ben"], [p3, "Ann"]]) {
      const vote = player.page.locator(".fc-roll-panel .fc-vote");
      await vote.waitFor({ timeout: 10000 });
      const value = await vote.locator("option", { hasText: `${who}-` }).first().getAttribute("value");
      await vote.locator("select[name=vote]").selectOption(value);
      await vote.locator("button[data-action=fcVote]").click();
      await vote.locator("p", { hasText: "You voted for" }).waitFor({ timeout: 10000 });
    }
    await popup.waitForFunction(() => document.querySelector("#debrief h3:nth-of-type(2)")?.textContent.includes("2 of 2"), null, { timeout: 10000 });
    return await popup.locator("#debrief ul.weekcycle").innerText();
  });
  await step("GM rules the mission met, scores Ben's secret objective, turns upgrades on and finishes", async () => {
    const ann0 = await status("Ann");
    await popup.locator("#run input[aria-label='Upgrade Points are spent and kept']").check();
    await popup.locator("#debrief select[aria-label='Mission objective']").selectOption("met");
    const ben = popup.locator("#debrief ul.objectives li", { hasText: "Ben:" }).first().locator("select").first();
    await ben.selectOption("met");
    await popup.waitForFunction(() => !document.querySelector("#debrief button.primary")?.disabled, null, { timeout: 10000 });
    await popup.locator("#debrief button", { hasText: "Finish debriefing" }).click();
    await p3.page.waitForFunction(() => game.messages.contents.some((m) => m.content.includes("fc-debrief")), null, { timeout: 10000 });
    const card = await p3.page.evaluate(() => {
      const div = document.createElement("div");
      div.innerHTML = game.messages.contents.filter((m) => m.content.includes("fc-debrief")).at(-1).content;
      return div.textContent;
    });
    if (!card.includes("Troubleshooter of the Weekcycle") || !card.includes("objective met")) throw new Error(`unexpected card: ${card}`);
    return `${ann0} → ${await status("Ann")}`;
  });
  await step("Player2 spends one of Ann's Upgrade Points on an extra clone", async () => {
    const before = await status("Ann");
    const up = p2.page.locator(".fc-roll-panel .fc-upgrade");
    await up.waitFor({ timeout: 10000 });
    await up.locator("select[name=buy]").selectOption("clone");
    await up.locator("button[data-action=fcUpgrade]").click();
    await popup.waitForFunction((b) => document.querySelector("#characters")?.textContent.includes("clones left") && !document.querySelector("#characters")?.textContent.includes(b), before, { timeout: 10000 });
    return `${before} → ${await status("Ann")}`;
  });
  await step("final check: no secret in any Foundry document on either player's client", async () => {
    await noLeak(p3.page, P3_NAME, ["PURGE", "Pyrokinesis"]);
    await noLeak(p2.page, P2_NAME, ["Communists", "Telepathy", `${RUN}-secret`]);
  });
  log("PLAY-THROUGH PASSED");
} catch {
  failed = true;
  log("PLAY-THROUGH FAILED");
} finally {
  await browser.close();
  if (server && server.exitCode === null) await crashServer();
  await rm(dataDir, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);

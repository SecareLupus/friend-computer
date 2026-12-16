// M3 Phase F: a GM who builds everything by hand, with every area pinned Quiet. No
// suggestion may appear unasked, and asking works in every area.
import { RUN, selectStartingWith, session, step } from "./lib.mjs";

const AREAS = ["Team", "Sector", "Mission", "Pacing", "People", "Rulings"];

const ok = await session("Hand GM", async ({ gm, p2, popup }) => {
  /** No idea, obligation, inline hint or queued event shows without being asked. */
  async function quiet(where) {
    await popup.waitForTimeout(300);
    const counts = await popup.evaluate(() => ({
      ideas: document.querySelectorAll("#feed .ideas li").length,
      obligations: document.querySelectorAll("#feed li.obligation, #feed ul.queued li").length,
      hints: document.querySelectorAll("ul.hints li").length,
      queued: document.querySelectorAll("ul.queued li").length,
      stars: document.querySelectorAll("#consequences tr.suggested").length,
    }));
    const bad = Object.entries(counts).filter(([, n]) => n > 0);
    if (bad.length > 0) throw new Error(`unasked suggestions after ${where}: ${JSON.stringify(counts)}`);
  }
  const sceneKeys = () => p2.page.evaluate(() => [...game.scenes].map((s) => s.getFlag("friend-computer", "map")).filter(Boolean));
  // The world keeps Scenes from earlier runs: match this game's sector code.
  const code = async () => (await popup.locator("#sector p strong").first().innerText()).match(/Sector ([A-Z]{3})/)?.[1] ?? "???";
  let key = "";

  await step("every area pinned Quiet; the feed has nothing to say", async () => {
    await popup.locator("#feed details.dial summary").click();
    for (const a of AREAS) {
      await popup.locator(`#feed select[aria-label='${a} assist']`).selectOption("quiet");
      await popup.waitForFunction((x) => document.querySelector("#feed details.dial summary")?.textContent.includes(`${x} Quiet`), a, { timeout: 10000 });
    }
    await quiet("pinning");
    return await popup.locator("#feed details.dial summary").innerText();
  });

  await step("two Troubleshooters written by hand", async () => {
    for (const [name, player] of [
      ["Ann", "Player2"],
      ["Ben", "Player3"],
    ]) {
      await popup.locator("#new-character").click();
      const form = popup.locator("#editor form");
      await form.locator("[name=name]").fill(name);
      await form.locator("[name=sector]").fill("HND");
      await selectStartingWith(form.locator("[name=owner]"), player);
      await form.locator("button[type=submit]").click();
      await popup.locator("#characters li", { hasText: `${name}-` }).waitFor({ timeout: 10000 });
    }
    await quiet("making Troubleshooters");
    return (await popup.locator("#characters li strong").allTextContents()).join(", ");
  });

  await step("a blank sector built from a room list; laid out by the generator", async () => {
    await popup.locator("#sector input[aria-label='Blank sector subsectors']").fill("2");
    await popup.locator("#sector button", { hasText: "Blank sector" }).click();
    const editor = popup.locator("#sector details.room-list-editor");
    await editor.waitFor({ timeout: 10000 });
    for (const room of ["Food vats", "Red dormitory", "Red dormitory", "IntSec station"]) {
      const n = await editor.locator("ul.room-list select").count();
      await selectStartingWith(editor.locator("select[aria-label='Add a room type']"), room);
      await popup.waitForFunction((k) => document.querySelectorAll("#sector details.room-list-editor ul.room-list select").length > k, n);
    }
    await editor.locator("select[aria-label='Link kind']").selectOption("lift");
    await selectStartingWith(editor.locator("select[aria-label='Link to']"), "Subsector 2");
    await editor.locator("button", { hasText: "Add link" }).click();
    await editor.locator("button", { hasText: "Save and lay out" }).click();
    await popup.locator("#sector .floor-host svg.floor").waitFor({ timeout: 10000 });
    key = `${await code()}/s1`;
    await p2.page.waitForFunction((k) => [...game.scenes].some((s) => s.getFlag("friend-computer", "map") === k), key, { timeout: 15000 });
    await quiet("laying out");
    return (await popup.locator("#sector svg.floor g.room text").allTextContents()).join(", ");
  });

  gm.page.on("console", (m) => (m.type() === "error" || m.type() === "warning") && console.log(`  [gm console ${m.type()}] ${m.text().slice(0, 400)}`));
  await step("the grid editor: grow the floor, draw a room, name it, save; the warning about reaching it doesn't block; Foundry's Scene follows", async () => {
    const wallsBefore = await gm.page.evaluate((k) => [...game.scenes].find((s) => s.getFlag("friend-computer", "map") === k)?.walls.size ?? 0, key);
    await popup.locator("#sector button", { hasText: "Edit in the grid editor" }).click();
    const grid = popup.locator("#sector .grid-editor");
    await grid.waitFor({ timeout: 10000 });
    const width = Number(await grid.locator("input[aria-label='Floor width']").inputValue());
    await grid.locator("input[aria-label='Floor width']").fill(String(width + 20));
    await grid.locator("input[aria-label='Floor width']").dispatchEvent("change");
    await popup.waitForFunction((w) => document.querySelector("#sector .grid-editor input[aria-label='Floor width']")?.value === String(w), width + 20);
    await grid.locator("select[aria-label='Grid tool']").selectOption("room");
    const svg = grid.locator("svg.floor");
    const box = await svg.boundingBox();
    const cells = width + 20;
    const cell = box.width / cells;
    const at = (cx, cy) => [box.x + (cx + 0.5) * cell, box.y + (cy + 0.5) * cell];
    const [x1, y1] = at(width + 4, 3);
    const [x2, y2] = at(width + 12, 9);
    await popup.mouse.move(x1, y1);
    await popup.mouse.down();
    await popup.mouse.move((x1 + x2) / 2, (y1 + y2) / 2, { steps: 4 });
    await popup.mouse.move(x2, y2, { steps: 4 });
    await popup.mouse.up();
    const name = grid.locator("input[aria-label='Room name']");
    await name.waitFor({ timeout: 10000 });
    await name.fill(`Spoon vault ${RUN}`);
    await name.dispatchEvent("change");
    await grid.locator(".grid-warnings", { hasText: "can't be reached" }).waitFor({ timeout: 10000 });
    await grid.locator("button", { hasText: "Save floor" }).click();
    await popup.locator("#sector svg.floor g.room text", { hasText: `Spoon vault ${RUN}` }).waitFor({ timeout: 10000 });
    await gm.page
      .waitForFunction(([n, k]) => ([...game.scenes].find((s) => s.getFlag("friend-computer", "map") === k)?.walls.size ?? 0) > n, [wallsBefore, key], { timeout: 15000 })
      .catch(async (e) => {
        const info = await gm.page.evaluate(() => [...game.scenes].map((s) => ({ key: s.getFlag("friend-computer", "map"), walls: s.walls.size, w: s.width, parts: s.getFlag("friend-computer", "parts") })));
        throw new Error(`${String(e).split("\n")[0]} ${JSON.stringify(info)}`);
      });
    const wallsAfter = await gm.page.evaluate((k) => [...game.scenes].find((s) => s.getFlag("friend-computer", "map") === k)?.walls.size ?? 0, key);
    if (wallsAfter <= wallsBefore) throw new Error(`Foundry walls ${String(wallsBefore)} → ${String(wallsAfter)}`);
    await quiet("the grid editor");
    return `Foundry walls ${String(wallsBefore)} → ${String(wallsAfter)}`;
  });

  const why = async (e) => {
    const info = await popup.evaluate(() => ({ error: document.querySelector("#error")?.textContent, slots: [...document.querySelectorAll("#mission li.slot")].map((li) => li.querySelector("textarea")?.value?.slice(0, 40) ?? "") }));
    throw new Error(`${String(e).split("\n")[0]} ${JSON.stringify(info)}`);
  };
  await step("a blank mission written by hand; Suggest fills a slot when asked; issued with a bait note", () => missionByHand().catch(why));
  async function missionByHand() {
    await popup.locator("#mission input[aria-label='Blank mission name']").fill(`Operation Spoon ${RUN}`);
    await popup.locator("#mission button", { hasText: "Start a blank mission" }).click();
    const add = popup.locator("#mission details.add");
    await add.waitFor({ timeout: 10000 });
    await add.locator("summary").click();
    const addSlot = async (fill) => {
      const n = await popup.locator("#mission li.slot").count();
      await fill(add);
      await add.locator("button[type=submit]").click();
      await popup.waitForFunction((k) => document.querySelectorAll("#mission li.slot").length > k, n, { timeout: 10000 });
      if (!(await add.evaluate((d) => d.open))) await add.locator("summary").click();
    };
    await addSlot(async (f) => {
      await f.locator("select[aria-label='New slot kind']").selectOption("section");
      await f.locator("input[aria-label='New slot title']").fill("Orders");
      await f.locator("textarea[aria-label='New slot text']").fill("Find the spoon.");
    });
    await addSlot(async (f) => {
      await f.locator("select[aria-label='New slot kind']").selectOption("section");
      await f.locator("input[aria-label='New slot title']").fill("Objective");
    });
    await addSlot(async (f) => {
      await f.locator("select[aria-label='New slot kind']").selectOption("objective");
      await f.locator("input[aria-label='New slot title']").fill("Society");
      await f.locator("textarea[aria-label='New slot text']").fill(`Keep the spoon ${RUN}`);
      await selectStartingWith(f.locator("select[aria-label='New objective: for whom']"), "Ann");
      await f.locator("select[aria-label='New objective: public or secret']").selectOption("secret");
      await f.locator("select[aria-label='New objective: when']").selectOption("later");
      await f.locator("input[aria-label='New objective: bait note']").fill(`Meet me by the vats ${RUN}`);
    });
    const blank = popup.locator("#mission li.slot").filter({ has: popup.locator("input[aria-label='Objective: title']") }).first();
    await blank.locator("button", { hasText: /^Suggest$/ }).click();
    await popup.waitForFunction(() => [...document.querySelectorAll("#mission li.slot textarea")].every((t) => t.value.trim() !== ""), null, { timeout: 10000 });
    const suggested = await popup.locator("#mission li.slot textarea").nth(2).inputValue();
    await quiet("writing the mission");
    await popup.locator("#mission button", { hasText: "Issue to players" }).click();
    await p2.page.waitForFunction((r) => document.body.innerText.includes(`Meet me by the vats ${r}`), RUN, { timeout: 10000 });
    await quiet("issuing");
    return `Suggest gave: "${suggested.slice(0, 60)}"`;
  }

  await step("an event written by hand in a room: a marker on the map; running it posts the players' line", async () => {
    const add = popup.locator("#events details.add");
    await add.locator("summary").click();
    await add.locator("input[aria-label='New event title']").fill(`Leak ${RUN}`);
    await selectStartingWith(add.locator("select[aria-label='New event place']"), "In the Food vats");
    await add.locator("textarea[aria-label='New event GM text']").fill("The vat seam splits.");
    await add.locator("textarea[aria-label='New event players\\' line']").fill(`A hiss from the vats ${RUN}`);
    await add.locator("button[type=submit]").click();
    await popup.locator("#sector .event-marker").first().waitFor({ timeout: 10000 });
    // The marker opens its card in the Events panel.
    await popup.locator("#sector .event-marker").first().dispatchEvent("click");
    const card = popup.locator("#events li.event", { hasText: `Leak ${RUN}` }).first();
    await card.locator("button", { hasText: "Run it" }).click();
    await p2.page.waitForFunction((r) => game.messages.contents.some((m) => m.content.includes(`A hiss from the vats ${r}`)), RUN, { timeout: 10000 });
    await quiet("running a hand-written event");
    return "posted";
  });

  await step("a blank NPC; Suggest fills a field when asked", async () => {
    const form = popup.locator("#npcs form", { has: popup.locator("input[aria-label='Blank NPC name']") });
    await form.locator("input[aria-label='Blank NPC name']").fill("Vera-O-HND-1");
    await form.locator("input[aria-label='Blank NPC role']").fill("Records clerk");
    await form.locator("button[type=submit]").click();
    const npc = popup.locator("#npcs li.npc", { hasText: "Vera-O-HND-1" });
    await npc.waitFor({ timeout: 10000 });
    await npc.locator(".npc-row", { hasText: "Quirk" }).locator("button", { hasText: "Suggest" }).click();
    await popup.waitForFunction(() => (document.querySelector("#npcs input[aria-label='Vera-O-HND-1: Quirk']")?.value ?? "") !== "", null, { timeout: 10000 });
    await quiet("making an NPC");
    return await popup.locator("#npcs input[aria-label='Vera-O-HND-1: Quirk']").inputValue();
  });

  await step("asking in Pacing and Rulings: beats outlined on request, nothing prepared until asked; Difficulty Suggest; the oracle", async () => {
    await popup.locator("#beats button", { hasText: "Outline beats for this mission" }).click();
    await popup.locator("#beats li.beat").first().waitFor({ timeout: 10000 });
    const prepared = await popup.locator("#beats li.beat .meta", { hasText: "Prepared:" }).count();
    if (prepared > 0) throw new Error("beats came with prepared events at Quiet");
    await popup.locator("#beats li.beat button", { hasText: "Prepare an event" }).first().click();
    await popup.locator("#beats li.beat .meta", { hasText: "Prepared:" }).first().waitFor({ timeout: 10000 });
    const f = popup.locator("#request form");
    await selectStartingWith(f.locator("[name=characterId]"), "Ann-");
    await f.locator("[name=difficulty]").fill("7");
    await f.locator("button", { hasText: "Suggest" }).click();
    await popup.waitForFunction(() => document.querySelector("#request form [name=difficulty]")?.value !== "7");
    await popup.locator("#oracle input[aria-label='Oracle question']").fill(`Is the spoon here? ${RUN}`);
    await popup.locator("#oracle button", { hasText: "Ask" }).click();
    await popup.locator("#oracle ol li", { hasText: RUN }).waitFor({ timeout: 10000 });
    await quiet("asking");
    return `DIFF ${await f.locator("[name=difficulty]").inputValue()}; oracle: ${await popup.locator("#oracle ol li", { hasText: RUN }).locator("strong").innerText()}`;
  });

  await step("own maps: with scene management off, moving the team makes no Foundry Scene", async () => {
    await popup.locator("#sector input[aria-label='Manage Foundry scenes']").uncheck();
    await popup.locator("#sector ul.subsectors li", { hasText: "Subsector 2" }).locator("button", { hasText: "Team goes here" }).click();
    await popup.waitForFunction(() => document.querySelector("#sector")?.textContent.includes("Subsector 2"), null, { timeout: 10000 });
    await p2.page.waitForTimeout(3000);
    const keys = await sceneKeys();
    const s2 = key.replace(/\/s1$/, "/s2");
    if (keys.includes(s2)) throw new Error(`a Scene was made for ${s2}`);
    await quiet("moving");
    return `no Scene for ${s2}`;
  });
});
process.exit(ok ? 0 : 1);

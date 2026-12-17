// M3 Phase F: an unprepared GM. Quick start, then the feed alone through a mission:
// obligations are accepted by doing nothing, The Computer's die prompts a correction and a
// failed roll shows the consequence table. Nothing reaches players unless the GM acts.
import { cards, followIdea, log, RUN, selectStartingWith, session, step } from "./lib.mjs";

const ok = await session("Unprepared GM", async ({ p2, p3, popup }) => {
  const eventCards = (page) => page.evaluate(() => game.messages.contents.filter((m) => m.content.includes("fc-event")).length);
  const ideaButtons = () => popup.locator("#feed .ideas li.idea button.primary").allTextContents();

  await step("an empty game: every area leads and the feed offers Quick start", async () => {
    await popup.locator("#feed details.dial summary", { hasText: "Team Lead · Sector Lead · Mission Lead · Pacing Lead · People Lead · Rulings Lead" }).waitFor({ timeout: 10000 });
    return (await ideaButtons()).join(" | ");
  });
  await step("Quick start: Troubleshooters for both players, a sector, a mission with beats; nothing issued", async () => {
    await followIdea(popup, "Quick start");
    await popup.locator("#beats li.beat").first().waitFor({ timeout: 20000 });
    await p2.page.waitForFunction(() => game.actors.some((a) => a.isOwner), null, { timeout: 15000 });
    await p3.page.waitForFunction(() => game.actors.some((a) => a.isOwner), null, { timeout: 15000 });
    const people = await popup.locator("#characters li strong").allTextContents();
    const levels = await popup.locator("#feed details.dial summary").innerText();
    if (!levels.includes("Team Lead") || !levels.includes("Sector Lead") || !levels.includes("Mission Lead")) throw new Error(`generated content moved the levels: ${levels}`);
    return `${people.join(", ")}; ${String(await popup.locator("#beats li.beat").count())} beats`;
  });

  // Follow the feed: issue when the briefing is due, run what is ready, go where the beat is, advance.
  const before = { events: await eventCards(p2.page), cards: (await cards(p2.page)).length };
  const previews = new Map();
  let floorPreview;
  let moved;
  let ranPrepared = 0;
  let rulings = false;
  const taken = [];
  for (let i = 0; i < 30; i++) {
    const ideas = await ideaButtons();
    // Remember what each prepared floor looks like.
    for (const ob of await popup.locator("#feed li.obligation[data-obligation^='floor:']").all()) {
      previews.set((await ob.locator("strong").innerText()).replace(/ is ready$/, ""), (await ob.locator("svg g.room text").allTextContents()).sort().join("|"));
    }
    const pick = ["Issue the mission", "Run it", "Take the team to", "Advance to"].find((p) => ideas.some((t) => t.startsWith(p)));
    if (!pick) break;
    if (pick === "Advance to") {
      // Advancing makes the next beat's event ready but posts nothing (D24).
      const n = await eventCards(p2.page);
      taken.push(await followIdea(popup, pick));
      await p2.page.waitForTimeout(500);
      if ((await eventCards(p2.page)) !== n) throw new Error("advancing posted an event to the players");
    } else if (pick === "Run it") {
      const n = await eventCards(p2.page);
      taken.push(await followIdea(popup, pick));
      await p2.page.waitForFunction((k) => game.messages.contents.filter((m) => m.content.includes("fc-event")).length > k, n, { timeout: 10000 }).catch(() => undefined);
      ranPrepared++;
    } else {
      taken.push(await followIdea(popup, pick));
      if (pick === "Take the team to") {
        moved = taken.at(-1);
        const name = moved.replace("Take the team to ", "");
        if (previews.has(name)) floorPreview = { name, rooms: previews.get(name) };
      }
    }
    if (pick === "Issue the mission") await p2.page.waitForFunction(() => game.messages.contents.some((m) => m.content.includes("fc-briefing") || m.content.includes("Briefing")), null, { timeout: 10000 });
    const phase = await popup.locator("#beats li.beat.current input[aria-label$='title']").inputValue();
    if (!rulings && phase.startsWith("Leg")) {
      rulings = true;
      await rulingsChecks();
    }
    if (phase.startsWith("Debriefing")) break;
  }
  await step("following the feed alone reached Debriefing", async () => {
    const current = await popup.locator("#beats li.beat.current input[aria-label$='title']").inputValue();
    if (!current.startsWith("Debriefing")) throw new Error(`stopped at "${current}" after: ${taken.join(" → ")}`);
    if (!rulings) throw new Error("never reached a leg");
    await p2.page.waitForFunction(() => game.messages.contents.some((m) => /debrief/i.test(m.content)), null, { timeout: 10000 });
    return `${String(taken.length)} clicks: ${taken.map((t) => t.split(" ").slice(0, 3).join(" ")).join(" → ")}`;
  });
  await step("prepared content was used as it was: events ran only when the GM said so; the prepared floor was the one the team found", async () => {
    const after = await eventCards(p2.page);
    if (ranPrepared > 0 && after <= before.events) throw new Error("running prepared events posted nothing");
    if (!floorPreview && previews.size > 0) {
      const [name, rooms] = [...previews.entries()].find(([n]) => !moved?.endsWith(n)) ?? [...previews.entries()][0];
      floorPreview = { name, rooms };
      moved = undefined;
    }
    if (!floorPreview) return `${String(ranPrepared)} prepared events run; no floor obligation seen`;
    if (!moved) {
      // No beat sent the team elsewhere: move there by hand, the obligation's named point.
      const sub = popup.locator("#sector ul.subsectors li", { hasText: floorPreview.name }).first();
      const announced = (await cards(p2.page)).length;
      await sub.locator("button", { hasText: "Team goes here" }).click();
      // The move is announced to everyone: let that card land before the idle check below.
      await p2.page.waitForFunction((n) => game.messages.filter((m) => m.visible && m.flags?.["friend-computer"]).length > n, announced, { timeout: 10000 });
    }
    await popup.waitForFunction((n) => document.querySelector("#sector p strong")?.textContent.includes(n), floorPreview.name, { timeout: 10000 });
    const rooms = (await popup.locator("#sector .floor-host svg.floor g.room text").allTextContents()).sort().join("|");
    if (rooms !== floorPreview.rooms) throw new Error(`the floor changed: ${floorPreview.rooms} vs ${rooms}`);
    return `${String(ranPrepared)} prepared events run; ${floorPreview.name} as previewed${moved ? ` (${moved})` : " (moved by hand)"}`;
  });
  await step("nothing reaches players while the GM does nothing", async () => {
    const seen = await cards(p2.page);
    const n = seen.length;
    await p2.page.waitForTimeout(3000);
    const now = await cards(p2.page);
    if (now.length !== n) throw new Error(`a card arrived with no GM action: ${now.slice(n).join(" || ").slice(0, 300)} (last before: ${String(seen.at(-1)).slice(0, 120)})`);
    return `${String(n - before.cards)} cards this mission, each from a GM click`;
  });

  // --- Rulings, in the first leg ---------------------------------------------------------------
  async function rulingsChecks() {
    await step("a GM-controlled Troubleshooter at Most Wanted: an IntSec event is queued in Obligations", async () => {
      await popup.locator("#run button", { hasText: "Random GM-controlled Troubleshooter" }).click();
      const li = popup.locator("#characters li").filter({ hasText: "GM-controlled" }).first();
      await li.waitFor({ timeout: 10000 });
      const name = await li.locator("strong").innerText();
      const details = li.locator("details").first();
      if (!(await details.evaluate((d) => d.open))) await details.locator("summary").click();
      for (let i = 1; i <= 5; i++) {
        await li.locator("button", { hasText: "+1" }).last().click();
        await popup.waitForFunction(([n, k]) => [...document.querySelectorAll("#characters li")].some((x) => x.textContent.includes(n) && x.textContent.includes(`${k}★`)), [name, i], { timeout: 10000 });
      }
      await popup.locator("#feed .obligations li.event", { hasText: "intsec heat" }).waitFor({ timeout: 10000 });
      rulings = name;
      return name;
    });
    await step("a hopeless roll: The Computer's die prepares a correction; the failure shows the consequence table", async () => {
      const name = String(rulings);
      const f = popup.locator("#request form");
      await selectStartingWith(f.locator("[name=characterId]"), name.split("-R-")[0] + "-R-");
      await f.locator("[name=action]").fill(`Talk past the guard ${RUN}`);
      await f.locator("[name=stat]").selectOption("chutzpah");
      await f.locator("[name=skill]").selectOption("bluff");
      await f.locator("[name=difficulty]").fill("10");
      await f.locator("button[type=submit]").click();
      const card = popup.locator("#rolls li.phase-requested").first();
      await card.locator("button", { hasText: "Accept for them" }).click();
      await popup.locator("#rolls li button", { hasText: /^Roll$/ }).first().click();
      await popup.locator("#rolls li button", { hasText: "Close Moxie & resolve" }).first().click();
      await popup.locator("#feed .obligations li.event", { hasText: "computer attention" }).waitFor({ timeout: 10000 });
      const table = popup.locator("#consequences details", { hasText: "Talk past the guard" }).first();
      await table.waitFor({ timeout: 10000 });
      const starred = await table.locator("tr.suggested").count();
      await table.locator("button", { hasText: "Done" }).click();
      return `${await table.locator("summary").innerText().catch(() => "table shown")}; ${String(starred)} suggested`;
    });
  }
  void log;
});
process.exit(ok ? 0 : 1);

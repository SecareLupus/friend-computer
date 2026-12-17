// M3.5: a GM who runs play from Foundry. After the console is opened, every click is made
// in Foundry's GM sidebar tab; players never get the tab or any of its data.
import { RUN, session, step } from "./lib.mjs";

const TAB = "friendComputer";

const ok = await session("Foundry GM", async ({ gm, p2, p3, popup }) => {
  const page = gm.page;
  const panel = page.locator(`#${TAB} .fc-gm-panel`);
  /** Click a panel button by its label (first match in the given list), then wait for the panel to change. */
  async function click(label, within = panel, { wait = true } = {}) {
    const button = within.locator("button[data-action=fcGm]", { hasText: label }).first();
    await button.waitFor({ timeout: 15000 });
    const before = await panel.innerText();
    await button.click();
    if (!wait) return;
    await page.waitForFunction(([sel, b]) => document.querySelector(sel)?.innerText !== b, [`#${TAB} .fc-gm-panel`, before], { timeout: 15000 }).catch(async (e) => {
      const err = await popup.locator("#error").innerText().catch(() => "");
      throw new Error(`"${label}" changed nothing (${String(e).split("\n")[0]}); console error: ${err}`);
    });
  }
  // Every click from here on is in Foundry; the console counts any it receives.
  await popup.evaluate(() => document.addEventListener("click", () => (globalThis.fcClicks = (globalThis.fcClicks ?? 0) + 1), true));

  await step("the GM has a Friend Computer sidebar tab; players don't", async () => {
    const button = page.locator(`#sidebar-tabs [data-tab="${TAB}"]`);
    await button.waitFor({ timeout: 15000 });
    for (const p of [p2, p3]) {
      if ((await p.page.locator(`#sidebar-tabs [data-tab="${TAB}"]`).count()) > 0) throw new Error("a player has the tab");
      if ((await p.page.locator(`#${TAB} .fc-gm-panel`).count()) > 0) throw new Error("a player rendered the panel");
    }
    await button.click();
    await panel.waitFor({ timeout: 10000 });
    return await panel.locator(".fc-dial summary").innerText();
  });

  await step("Quick start from Foundry: the console fills team, sector and mission; the tab shows the obligations", async () => {
    await click("Quick start");
    await panel.locator("li.fc-obligation").first().waitFor({ timeout: 20000 });
    await popup.locator("#beats li.beat").first().waitFor({ timeout: 10000 });
    const badge = await page.locator(`#sidebar-tabs [data-tab="${TAB}"] ~ .notification-pip`).getAttribute("data-count");
    if (process.env.FC_SHOT) await page.screenshot({ path: process.env.FC_SHOT });
    return `${String(await panel.locator("li.fc-obligation").count())} obligations (badge ${badge}); ${String(await popup.locator("#characters li").count())} Troubleshooters`;
  });

  await step("snooze from Foundry hides the idea in the console too", async () => {
    // Not the Advance idea: the mission needs it later.
    const li = panel.locator("li.fc-idea").filter({ hasNotText: "Advance to" }).last();
    const id = await li.getAttribute("data-item");
    await click("Snooze", li);
    await popup.waitForFunction((i) => !document.querySelector(`#feed li.idea[data-idea="${i}"]`), id, { timeout: 10000 });
    return id;
  });

  const tabTo = async (name) => {
    await panel.locator("button[data-action=fcGmTab]", { hasText: name }).click();
    await page.locator(`#${TAB} .fc-gm-tabs button.fc-active`, { hasText: name }).waitFor({ timeout: 5000 });
  };

  await step("a roll from Foundry: requested with a suggested Difficulty, the player accepts and rolls, the GM resolves", async () => {
    await tabTo("Rolls");
    const form = panel.locator("details.fc-request");
    await form.locator("summary").click();
    const char = await form.locator("[name=characterId] option").first().getAttribute("value");
    await form.locator("[name=action]").fill(`Talk past the guard ${RUN}`);
    await form.locator("[name=stat]").selectOption("chutzpah");
    await form.locator("[name=skill]").selectOption("bluff");
    await form.locator("button", { hasText: "Suggest" }).click();
    const diff = await form.locator("[name=difficulty]").inputValue();
    await form.locator("[name=difficulty]").selectOption("10");
    await click("Request roll", form);
    // The player whose Troubleshooter it is accepts and rolls in their own panel.
    let player;
    await Promise.any([p2, p3].map((p) => p.page.locator(".fc-roll-panel button[data-action=fcAccept]").waitFor({ timeout: 10000 }).then(() => (player ??= p))));
    await player.page.locator(".fc-roll-panel button[data-action=fcAccept]").click();
    await player.page.locator(".fc-roll-panel button[data-action=fcRoll]").waitFor({ timeout: 10000 });
    await player.page.locator(".fc-roll-panel button[data-action=fcRoll]").click();
    await panel.locator("li.fc-roll .fc-dice").waitFor({ timeout: 15000 });
    await click("Close Moxie & resolve");
    await page.waitForFunction((t) => !document.querySelector(`#${t} li.fc-roll`), TAB, { timeout: 10000 });
    return `${char}: suggested DIFF ${diff}, asked 10; resolved`;
  });

  await step("the failure's consequence table is in Rulings: apply a suggested row, then Done", async () => {
    await tabTo("Rulings");
    const table = panel.locator("details.fc-failure").first();
    await table.waitFor({ timeout: 10000 });
    const starred = await table.locator("tr.fc-suggested").count();
    const row = table.locator("tr", { has: page.locator("button", { hasText: "Apply" }) }).first();
    const label = await row.locator("td").first().innerText();
    const logged = await popup.locator("#log li").count();
    await click("Apply", row, { wait: false });
    await popup.waitForFunction((n) => document.querySelectorAll("#log li").length > n, logged, { timeout: 10000 });
    await click("Done", table);
    await page.waitForFunction((t) => !document.querySelector(`#${t} details.fc-failure`), TAB, { timeout: 10000 });
    await popup.waitForFunction(() => !document.querySelector("#consequences details"), null, { timeout: 10000 });
    return `${String(starred)} suggested; applied "${label.trim()}"; gone from the console too`;
  });

  await step("the oracle from Foundry", async () => {
    const o = panel.locator("[data-form=oracle]");
    await o.locator("[name=question]").fill(`Is the guard bribable? ${RUN}`);
    await click("Ask", o);
    const answer = panel.locator("ol.fc-oracle li", { hasText: RUN });
    await answer.waitFor({ timeout: 10000 });
    return await answer.locator("strong").innerText();
  });

  await step("Events tab: a random event drawn, its players' line edited, run; the players get it", async () => {
    await tabTo("Events");
    const draw = panel.locator("[data-form=draw]");
    await click("Random event", draw);
    const card = panel.locator("li.fc-event").first();
    await card.waitFor({ timeout: 10000 });
    await card.locator("[name=players]").fill(`Something stirs ${RUN}`);
    await card.locator("[name=to]").selectOption("");
    await click("Save text", card, { wait: false });
    // A redraw writes the saved text into the textarea's content (innerText ignores textareas).
    await page.waitForFunction(([t, r]) => document.querySelector(`#${t} li.fc-event textarea[name=players]`)?.defaultValue.includes(r), [TAB, RUN], { timeout: 10000 });
    await click("Run it", panel.locator("li.fc-event").first());
    await p2.page.waitForFunction((r) => game.messages.contents.some((m) => m.content.includes(`Something stirs ${r}`)), RUN, { timeout: 10000 });
    return "posted to everyone";
  });

  await step("Team tab: a flag for the first Troubleshooter, with a reason", async () => {
    await tabTo("Team");
    const member = panel.locator("li.fc-member").first();
    const before = await member.locator(".fc-muted").first().innerText();
    await member.locator("[name=reason]").fill(`Muttered ${RUN}`);
    await click("Flag +1", member);
    const after = await panel.locator("li.fc-member").first().locator(".fc-muted").first().innerText();
    await popup.locator("#log li", { hasText: `Muttered ${RUN}` }).waitFor({ timeout: 10000 });
    return `${before.split(" · ")[2]} → ${after.split(" · ")[2]}`;
  });

  await step("Map tab: the team moves; Foundry switches Scene", async () => {
    await tabTo("Map");
    const li = panel.locator("ul.fc-subsectors li", { has: page.locator("button", { hasText: "Team goes here" }) }).first();
    const name = await li.locator("strong").innerText();
    await click("Team goes here", li);
    await page.waitForFunction((n) => game.scenes.active?.name.includes(n), name, { timeout: 15000 });
    return name;
  });

  await step("the Feed tab alone carries the mission to the Debriefing", async () => {
    await tabTo("Feed");
    const taken = [];
    const beatTitle = async () => (await popup.locator("#beats li.beat.current input[aria-label$='title']").inputValue()).trim();
    for (let i = 0; i < 30 && !(await beatTitle()).startsWith("Debriefing"); i++) {
      // Areas at Help keep their ideas in a folded section: open it so they can be clicked.
      const hints = panel.locator("details.fc-hints");
      if ((await hints.count()) > 0 && !(await hints.evaluate((d) => d.open))) await hints.locator("summary").click();
      const ideas = await panel.locator("li.fc-idea button.fc-primary").allTextContents();
      const pick = ["Issue the mission", "Run it", "Take the team to", "Advance to"].find((p) => ideas.some((t) => t.startsWith(p)));
      if (!pick) throw new Error(`no way forward at "${await beatTitle()}": ${ideas.join(" | ")}`);
      const label = ideas.find((t) => t.startsWith(pick));
      await click(label, panel.locator("li.fc-idea", { hasText: label }).first());
      taken.push(pick);
    }
    if (!(await beatTitle()).startsWith("Debriefing")) throw new Error(`stopped at ${await beatTitle()}`);
    await p2.page.waitForFunction(() => game.messages.contents.some((m) => /debrief/i.test(m.content)), null, { timeout: 10000 });
    return `${String(taken.length)} clicks: ${taken.join(" → ")}`;
  });

  await step("not one click was made in the console", async () => {
    const n = await popup.evaluate(() => globalThis.fcClicks ?? 0);
    if (n > 0) throw new Error(`${String(n)} clicks in the console`);
    return "0";
  });

  await step("players' clients hold no GM view", async () => {
    for (const p of [p2, p3]) {
      const leaked = await p.page.evaluate(() => JSON.stringify([...game.settings.storage.values()].map((s) => (s.contents ?? []).map((x) => x.value))).includes("\"feed\""));
      if (leaked) throw new Error("feed data in a player's settings");
      if ((await p.page.locator(".fc-gm-panel").count()) > 0) throw new Error("a player has the panel");
    }
    return "none";
  });
});
process.exit(ok ? 0 : 1);

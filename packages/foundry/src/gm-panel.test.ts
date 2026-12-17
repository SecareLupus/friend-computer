import { describe, expect, it } from "vitest";
import { createGameState, type FeedModel, type GmView } from "@friend-computer/core";
import { gmPanel } from "./gm-panel.js";

const gm = { kind: "gm" } as const;
const levels = { team: "lead", sector: "help", mission: "quiet", pacing: "lead", people: "lead", rulings: "lead" } as const;
const feed = (over: Partial<FeedModel> = {}): FeedModel => ({
  levels,
  auto: levels,
  obligations: [{ id: "beat:b2", area: "pacing", title: "Next beat: <Leg>", text: "has a prepared event.", buttons: [{ label: "Advance now", primary: true, action: { type: "advanceBeat", by: gm } }] }],
  ideas: [{ id: "lull", area: "pacing", text: "No event for 12 minutes.", buttons: [{ label: "Draw an event here", primary: true, command: { name: "idea", id: "lull" } }, { label: "Snooze", command: { name: "snooze", id: "lull" } }] }],
  hints: [],
  topline: [{ id: "rolls", area: "rulings", importance: 85, text: "1 roll waiting for you." }],
  reports: [
    { id: "rolls", area: "rulings", importance: 85, text: "1 roll waiting for you." },
    { id: "npcs", area: "people", importance: 10, text: "0 NPCs made." },
  ],
  ...over,
});
const view = (f = feed()): GmView => ({ state: createGameState("g"), feed: f, failures: [], itemEffects: {} });

describe("the GM's Foundry panel (M3.5)", () => {
  it("without the console it says so and offers to open it; nothing else", () => {
    const p = gmPanel(undefined, false);
    expect(p.html).toContain("console is closed");
    expect(p.html).toContain('data-action="fcOpenConsole"');
    expect(p.buttons).toEqual([]);
    expect(p.badge).toBe(0);
    expect(gmPanel(view(), false).html).toContain("console is closed");
  });

  it("the feed: topline, obligations, ideas, every report and the dial; buttons numbered in order, text escaped", () => {
    const p = gmPanel(view(), true);
    expect(p.badge).toBe(1);
    expect(p.html).toContain("Next beat: &lt;Leg&gt;");
    expect(p.html).not.toContain("<Leg>");
    expect(p.buttons.map((b) => b.label)).toEqual(["Advance now", "Draw an event here", "Snooze"]);
    expect(p.html).toContain('data-button="0" class="fc-primary">Advance now');
    expect(p.html).toContain('data-button="2">Snooze');
    // The button carries what to do: an engine action, or a command for the console.
    expect(p.buttons[0]?.action?.type).toBe("advanceBeat");
    expect(p.buttons[1]?.command).toEqual({ name: "idea", id: "lull" });
    expect(p.html).toContain('<ul class="fc-topline"><li data-report="rolls">1 roll waiting for you.</li></ul>');
    expect(p.html).toContain('data-report="npcs"');
    expect(p.html).toContain('<select data-pin="mission" aria-label="Mission assist">');
    expect(p.html).toContain("Mission Quiet");
  });

  it("an empty feed reads as quiet", () => {
    const p = gmPanel(view(feed({ obligations: [], ideas: [], topline: [] })), true);
    expect(p.html).toContain("Nothing prepared is waiting for you.");
    expect(p.html).toContain("No ideas right now.");
    expect(p.html).toContain("Nothing urgent.");
    expect(p.badge).toBe(0);
  });
});

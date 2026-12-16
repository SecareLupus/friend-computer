import { describe, expect, it } from "vitest";
import type { GameEvent } from "@friend-computer/core";
import { chatDataFor, privateLine, escapeHtml, whisperFor, type UserInfo } from "./render.js";

const users: UserInfo[] = [
  { id: "gm1", name: "GM", isGM: true },
  { id: "p1", name: "Alice", isGM: false },
  { id: "p2", name: "Bob <script>", isGM: false },
];

describe("whisperFor", () => {
  it("maps audiences to whisper lists", () => {
    expect(whisperFor({ kind: "all" }, users)).toEqual([]);
    expect(whisperFor({ kind: "gm" }, users)).toEqual(["gm1"]);
    expect(whisperFor({ kind: "players", playerIds: ["p1", "p2"] }, users)).toEqual(["p1", "p2"]);
  });

  it("never broadcasts when no audience player exists: falls back to GM only", () => {
    expect(whisperFor({ kind: "players", playerIds: ["ghost"] }, users)).toEqual(["gm1"]);
    expect(whisperFor({ kind: "players", playerIds: ["ghost", "p1"] }, users)).toEqual(["p1"]);
  });
});

describe("chatDataFor", () => {
  const by = { kind: "player", playerId: "p1" } as const;
  const roll: GameEvent = {
    id: 1, type: "nodeRolled", by, audience: { kind: "all" }, label: "<b>x</b>",
    result: { node: 2, dice: [5, 1], computerDie: 6, treasonStars: 0, successes: 2, attentionThreshold: 6, computerAttention: true },
  };

  it("renders a roll card with escaped label and attention", () => {
    const data = chatDataFor(roll, users, "fc")!;
    expect(data.content).toContain("&lt;b&gt;x&lt;/b&gt;");
    expect(data.content).toContain("[5 1] + Computer die 6");
    expect(data.content).toContain("paying attention");
    expect(data.whisper).toEqual([]);
    expect(data.speaker).toEqual({ alias: "Alice" });
  });

  it("never puts a restricted event in chat; recipients get a private line instead", () => {
    const note: GameEvent = {
      id: 2, type: "noteSent", by, to: ["p2"], text: "<img onerror=x>",
      audience: { kind: "players", playerIds: ["p2", "p1"] },
    };
    expect(chatDataFor(note, users, "fc")).toBeUndefined();
    const name = (id: string) => users.find((u) => u.id === id)?.name ?? "?";
    expect(privateLine(note, () => "x", name)).toBe("Note from Alice to Bob <script>: <img onerror=x>"); // panel escapes on render
    const gmOnly: GameEvent = { id: 3, type: "nodeRolled", by: { kind: "gm" }, audience: { kind: "gm" }, result: { node: 1, dice: [5], computerDie: 1, treasonStars: 0, successes: 1, attentionThreshold: 6, computerAttention: false } };
    expect(chatDataFor(gmOnly, users, "fc")).toBeUndefined();
    expect(privateLine(gmOnly, () => "x", name)).toBeUndefined();
  });

  it("does not render gate events", () => {
    const gate: GameEvent = { id: 3, type: "draftDiscarded", draftId: 1, by: { kind: "gm" }, audience: { kind: "gm" } };
    expect(chatDataFor(gate, users, "fc")).toBeUndefined();
  });

  it("escapes all HTML-significant characters", () => {
    expect(escapeHtml(`<a href="x">'&'</a>`)).toBe("&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;");
  });
});

describe("missions", () => {
  const gm = { kind: "gm" } as const;
  it("puts the issued briefing in chat, escaped; the secret objective only as a private line", () => {
    const issued: GameEvent = { id: 9, type: "missionIssued", by: gm, audience: { kind: "all" }, briefing: { title: "Op <x>", sections: [{ title: "Mission", text: "Go\nnow" }] } };
    const data = chatDataFor(issued, users, "fc")!;
    expect(data.content).toContain("Op &lt;x&gt;");
    expect(data.content).toContain("Go<br>now");
    const objective: GameEvent = { id: 10, type: "objectiveIssued", by: gm, audience: { kind: "players", playerIds: ["p1"] }, characterId: "c1", objectives: ["Steal it", "Hide it"] };
    expect(chatDataFor(objective, users, "fc")).toBeUndefined();
    expect(privateLine(objective, () => "Ann", () => "")).toBe("Secret objectives for Ann: • Steal it • Hide it");
  });
});

describe("events (M2.5)", () => {
  const gm = { kind: "gm" } as const;
  it("a public event is a chat card; a private one is a feed line only", () => {
    const pub: GameEvent = { id: 9, type: "eventRan", by: gm, audience: { kind: "all" }, title: "Crowd <b>", text: "It surges.\nRun." };
    const card = chatDataFor(pub, users, "fc")!;
    expect(card.content).toContain("fc-event");
    expect(card.content).toContain("Crowd &lt;b&gt;");
    expect(card.content).toContain("It surges.<br>Run.");
    expect(privateLine(pub, () => "", () => "")).toBeUndefined();
    const priv: GameEvent = { ...pub, audience: { kind: "players", playerIds: ["p1"] }, characterId: "c1" };
    expect(chatDataFor(priv, users, "fc")).toBeUndefined();
    expect(privateLine(priv, () => "", () => "")).toBe("Crowd <b>: It surges.\nRun.");
  });
});

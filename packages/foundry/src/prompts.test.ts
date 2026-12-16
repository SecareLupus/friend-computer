import { describe, expect, it } from "vitest";
import { blankCharacter, publicCharacter, type PlayerView, type RollView } from "@friend-computer/core";
import { allSecrets, ownershipFor, planActorSync, viewFor } from "./mirror.js";
import { creationHtml, creationNeedsMe, extrasHtml, needsPlayer, panelHtml, promptsFor } from "./prompts.js";
import { chatDataFor, rollStepHtml } from "./render.js";
import { sheetContext } from "./sheet.js";

const ann = { ...blankCharacter("Ann"), id: "c1", owner: "alice" };
const ben = { ...blankCharacter("Ben"), id: "c2", owner: "bob" };
const secret = { society: "Romantics", treasonousGear: [], evidence: [], favours: [] };

const roll = (over: Partial<RollView>): RollView => ({
  id: 1,
  characterId: "c1",
  action: "Shoot <the> bot",
  terms: { stat: "violence", skill: "guns", secret: false },
  difficulty: 2,
  phase: "requested",
  spends: [],
  moxieOrder: ["c1", "c2"],
  moxieTurn: 0,
  effect: "none",
  ...over,
});

const view = (rolls: RollView[], mine = "c1"): PlayerView => ({
  playerId: mine === "c1" ? "alice" : "bob",
  characters: [publicCharacter({ ...ann, secret }), publicCharacter({ ...ben, secret })],
  secrets: { [mine]: secret },
  rolls,
  accusations: [],
  powerUses: [],
  favours: [],
});

describe("player prompts", () => {
  it("asks the roller to answer, then for gear; others wait", () => {
    expect(promptsFor(view([roll({})])).map((p) => p.kind)).toEqual(["answer"]);
    expect(promptsFor(view([roll({})], "c2")).map((p) => p.kind)).toEqual(["wait"]);
    expect(promptsFor(view([roll({ phase: "agreed" })])).map((p) => p.kind)).toEqual(["gear"]);
  });

  it("gives Moxie turns in order (D20), then opens Moxie to everyone", () => {
    const first = roll({ phase: "moxie", moxieTurn: 0 });
    expect(promptsFor(view([first]))[0]).toMatchObject({ kind: "moxie", characterId: "c1", inTurn: true });
    expect(promptsFor(view([first], "c2"))[0]).toMatchObject({ kind: "wait" });
    const open = roll({ phase: "moxie", moxieTurn: 2 });
    expect(promptsFor(view([open], "c2"))[0]).toMatchObject({ kind: "moxie", characterId: "c2", inTurn: false });
  });

  it("escapes everything it renders", () => {
    const html = panelHtml(view([roll({})]), promptsFor(view([roll({})])));
    expect(html).toContain("Shoot &lt;the&gt; bot");
    expect(html).not.toContain("<the>");
  });

  it("shows no dice on secret rolls", () => {
    const r = roll({ phase: "moxie", terms: { stat: "violence", skill: "guns", secret: true }, perceived: "failure" });
    const html = panelHtml(view([r]), promptsFor(view([r])));
    expect(html).toContain("You don't see the dice");
    expect(html).toContain("it seemed to fail");
  });
});

describe("roll chat cards", () => {
  it("never makes a ChatMessage for a restricted roll step (Foundry sends whispers to every client)", () => {
    const secret = roll({ terms: { stat: "violence", skill: "guns", secret: true } });
    const event = { id: 9, type: "rollUpdated", by: { kind: "gm" }, audience: { kind: "players", playerIds: ["bob"] }, change: "declareGear", roll: secret } as const;
    expect(chatDataFor(event, [{ id: "bob", name: "Bob", isGM: false }], "fc")).toBeUndefined();
    const dice = { node: 1, faces: [5, 2], flipped: [false, false], treasonStars: 0, attentionThreshold: 6, computerAttention: false };
    expect(chatDataFor({ ...event, audience: { kind: "all" }, roll: roll({ dice }) }, [], "fc")).toMatchObject({ whisper: [] });
  });

  it("cards only the steps players should see in chat", () => {
    expect(rollStepHtml("acceptRoll", roll({}), "Ann")).toBeUndefined();
    expect(rollStepHtml("cancelRoll", roll({}), "Ann")).toContain("cancelled");
    const dice = { node: 2, faces: [5, 1, 6], flipped: [false, false, false], treasonStars: 0, attentionThreshold: 6, computerAttention: true };
    expect(rollStepHtml("declareGear", roll({ dice }), "Ann")).toContain("The Computer is paying attention");
    expect(rollStepHtml("declareGear", roll({ terms: { stat: "violence", skill: "guns", secret: true } }), "Ann")).toContain("in secret");
    // Secret result: nothing in chat; the GM narrates.
    expect(rollStepHtml("closeMoxie", roll({ terms: { stat: "violence", skill: "guns", secret: true } }), "Ann")).toBeUndefined();
  });
});

describe("actor mirror plan", () => {
  const pub = [publicCharacter({ ...ann, secret })];

  it("creates, updates only on change, and deletes only its own actors", () => {
    const created = planActorSync([], pub);
    expect(created.create).toHaveLength(1);
    expect(created.create[0]).toMatchObject({ name: "Ann-R-AAA-1", characterId: "c1", ownership: { default: 2, alice: 3 } });
    expect(created.create[0]!.json).not.toContain("Romantics");

    const w = created.create[0]!;
    const same = planActorSync([{ id: "a1", name: w.name, characterId: "c1", json: w.json, ownership: w.ownership }], pub);
    expect(same).toEqual({ create: [], update: [], delete: [] });

    const moved = planActorSync([{ id: "a1", name: w.name, characterId: "c1", json: w.json, ownership: { default: 2 } }], pub);
    expect(moved.update).toHaveLength(1);

    // Foundry adds the creating GM as owner; that is not a change.
    const withGm = { ...w.ownership, gm1: 3 };
    expect(planActorSync([{ id: "a1", name: w.name, characterId: "c1", json: w.json, ownership: withGm }], pub, ["gm1"]).update).toEqual([]);

    const handMade = { id: "x", name: "Troubleshooter2", characterId: "", json: "", ownership: {} };
    const gone = planActorSync([handMade, { id: "a9", name: "Old", characterId: "c9", json: "{}", ownership: {} }], pub);
    expect(gone.delete).toEqual(["a9"]);
  });

  it("gives unowned characters no owner", () => {
    expect(ownershipFor(publicCharacter({ ...blankCharacter("Npc"), id: "c3", secret }))).toEqual({ default: 2 });
  });

  it("sends players their own view, or public data only", () => {
    const m = { characters: pub, views: [view([], "c1")] };
    expect(viewFor(m, "alice")?.secrets).toEqual({ c1: secret });
    expect(viewFor(m, "carol")).toEqual({ playerId: "carol", characters: pub, secrets: {}, rolls: [], accusations: [], powerUses: [], favours: [] });
    expect(viewFor(undefined, "alice")).toBeUndefined();
    expect(allSecrets(m)).toEqual({ c1: secret });
  });
});

describe("sheet context", () => {
  it("reads the mirrored JSON and tolerates junk", () => {
    const ctx = sheetContext(JSON.stringify(publicCharacter({ ...ann, secret })), undefined);
    expect(ctx).toMatchObject({ fullName: "Ann-R-AAA-1", flag: "Loyal", woundPenalty: 0 });
    expect(sheetContext("not json", undefined)).toBeUndefined();
    expect(sheetContext("", undefined)).toBeUndefined();
  });
});

describe("Phase C panel", () => {
  const combat = { round: 2, startIndex: 0, computerFirst: true, computerFirstNext: false, nextCombatantId: 3, combatants: [
    { id: "k1", characterId: "c1", name: "Ann", bump: 0 },
    { id: "k2", name: "Bot <x>", clearance: "red" as const, bump: 1 },
  ] };

  it("shows initiative with a bump control only for my combatant", () => {
    const html = extrasHtml({ ...view([]), combat }, []);
    expect(html).toContain("round 2");
    expect(html).toContain("the Computer acts first");
    expect(html.match(/data-action="fcBump"/g)).toHaveLength(1);
    expect(html).toContain('data-combatant="k1"');
    expect(html).toContain("Bot &lt;x&gt; (+1)");
  });

  it("asks me to pay for a priced favour, and offers the power form only with a power", () => {
    const v = { ...view([]), favours: [{ id: 4, characterId: "c1", source: "secretSociety" as const, request: "A laser", phase: "priced" as const, cost: 2 }] };
    expect(needsPlayer(v)).toBe(true);
    expect(needsPlayer(view([]))).toBe(false);
    const html = extrasHtml(v, ["Note from GM: <b>hi</b>"]);
    expect(html).toContain('data-action="fcFavourAccept"');
    expect(html).not.toContain("Use your mutant power");
    expect(html).toContain("&lt;b&gt;hi&lt;/b&gt;");
    const powered = { ...view([]), secrets: { c1: { ...secret, mutantPower: "Charm" } } };
    expect(extrasHtml(powered, [])).toContain("Use your mutant power (Charm)");
  });

  it("cards public combat and accusation events, never private ones", () => {
    const by = { kind: "gm" } as const;
    expect(chatDataFor({ id: 1, type: "combatUpdated", by, audience: { kind: "all" }, change: "nextRound", combat }, [], "fc")?.content).toContain("The Computer acts first");
    expect(chatDataFor({ id: 2, type: "combatUpdated", by, audience: { kind: "all" }, change: "setBump", combat }, [], "fc")).toBeUndefined();
    const accusation = { id: 1, accuserId: "c1", accusedId: "c2", charge: "<Commie>", private: false, sameClearance: true };
    expect(chatDataFor({ id: 3, type: "accusationUpdated", by, audience: { kind: "all" }, change: "made", accusation }, [], "fc")?.content).toContain("&lt;Commie&gt;");
    expect(chatDataFor({ id: 4, type: "accusationUpdated", by, audience: { kind: "players", playerIds: ["alice"] }, change: "made", accusation: { ...accusation, private: true } }, [], "fc")).toBeUndefined();
  });
});

describe("creation panel", () => {
  const tables = {
    serviceGroups: [{ id: "plc", name: "PLC", stat: "chutzpah" as const, minusSkills: ["program", "melee"] as ("program" | "melee")[] }],
    societies: [{ id: "purge", name: "PURGE <x>", plusSkill: "demolition" as const, minusSkill: "stealth" as const }],
    powers: [{ id: "tk", name: "Telekinesis" }],
    startingGear: [],
  };
  const creation = (mode: "draft" | "free", over = {}) => ({
    mode, tables, round: 1, startSeat: 0, turn: 0,
    seats: [{ playerId: "alice", sector: "ZAP", skills: { guns: 2 }, ...over }, { playerId: "bob", sector: "BOO", skills: { guns: 2 } }],
  });
  const v = (c: ReturnType<typeof creation>, me = "alice") => ({ ...view([]), playerId: me, creation: c });
  const name = (id: string) => (id === "alice" ? "Alice" : "Bob");

  it("prompts the picker and anyone with an incomplete seat", () => {
    expect(creationNeedsMe(v(creation("draft")))).toBe(true);
    const complete = { name: "Ann", serviceGroupId: "plc", societyId: "purge", powerId: "tk", violenceButton: "x", treasonButton: "y" };
    expect(creationNeedsMe(v({ ...creation("draft", complete), turn: 1 }))).toBe(false); // Bob's pick, Ann has all her picks
    expect(needsPlayer(v(creation("draft")))).toBe(true);
  });

  it("offers the draft only on my turn, escapes table names, and shows everyone's ratings", () => {
    const mine = creationHtml(v(creation("draft")), name);
    expect(mine).toContain('data-action="fcDraft"');
    expect(mine).toContain("PURGE &lt;x&gt;");
    expect(mine).toContain("your pick");
    const bobs = creationHtml(v(creation("draft"), "bob"), name);
    expect(bobs).not.toContain('data-action="fcDraft"');
    expect(bobs).toContain("Alice picks");
  });

  it("free mode shows the ten rating selects", () => {
    const html = creationHtml(v(creation("free")), name);
    expect(html.match(/name="free-?\d"/g)).toHaveLength(10);
    expect(html).toContain('data-action="fcFreeSkills"');
  });

  it("cards draft picks publicly", () => {
    const users = [{ id: "alice", name: "Alice", isGM: false }, { id: "bob", name: "Bob", isGM: false }];
    const data = chatDataFor({ id: 1, type: "creationUpdated", by: { kind: "gm" }, audience: { kind: "all" }, change: "drafted",
      pick: { round: 2, picker: "alice", skill: "bluff", receiver: "bob", receiverSkill: "charm" } }, users, "fc");
    expect(data?.content).toContain("Alice takes Bluff +2");
    expect(data?.content).toContain("Bob gets Charm −2 (already rated Bluff)");
    expect(chatDataFor({ id: 2, type: "creationUpdated", by: { kind: "player", playerId: "alice" }, audience: { kind: "gm" }, change: "details", playerId: "alice" }, users, "fc")).toBeUndefined();
  });
});

describe("debriefing panel", () => {
  it("offers a vote for anyone but me, and needs me until I vote", () => {
    const v = { ...view([]), debrief: { voting: true, finished: false, upgrades: false } };
    const html = extrasHtml(v, []);
    expect(html).toContain('data-action="fcVote"');
    const vote = html.slice(html.indexOf("fc-vote"), html.indexOf("</section>", html.indexOf("fc-vote")));
    expect(vote).toContain('value="c2"');
    expect(vote).not.toContain('value="c1"');
    expect(needsPlayer(v)).toBe(true);
    expect(needsPlayer({ ...v, debrief: { ...v.debrief, myVote: "c2" } })).toBe(false);
  });

  it("offers UP spending only after the debriefing, with upgrades on, to characters with UP", () => {
    const withUp = { ...view([]), characters: [publicCharacter({ ...ann, secret, upgradePoints: 2 }), publicCharacter({ ...ben, secret })] };
    expect(extrasHtml({ ...withUp, debrief: { voting: false, finished: true, upgrades: false } }, [])).not.toContain("fcUpgrade");
    const html = extrasHtml({ ...withUp, debrief: { voting: false, finished: true, upgrades: true } }, []);
    expect(html.match(/data-action="fcUpgrade"/g)).toHaveLength(1);
    expect(html).toContain("2 Upgrade Points");
  });
});

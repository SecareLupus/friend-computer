import { describe, expect, it } from "vitest";
import { apply, blankCharacter, createGameState, migrateState, validDetailTable, validNpcTables, type Action, type GameState, type NpcTables } from "@friend-computer/core";
import {
  BOT_DRAFT,
  BOT_KITS,
  BOT_TABLES,
  DETAIL_TABLES,
  DETAILS_DRAFT,
  FAVOUR_MENUS,
  FAVOURS_DRAFT,
  favourMenu,
  FIRST_NAMES,
  MUTANT_POWERS,
  NPC_KITS,
  NPC_LOOKS,
  NPC_PLANS,
  NPC_QUIRKS,
  NPC_QUOTES,
  NPC_ROLES,
  SECRET_SOCIETIES,
  SERVICE_GROUPS,
} from "./index.js";

const gm = { kind: "gm" } as const;
const tables: NpcTables = {
  roles: NPC_ROLES,
  quirks: NPC_QUIRKS,
  looks: NPC_LOOKS,
  plans: NPC_PLANS,
  quotes: NPC_QUOTES,
  societies: SECRET_SOCIETIES.map((s) => s.name),
  powers: MUTANT_POWERS.map((p) => p.name),
  kits: NPC_KITS,
  names: FIRST_NAMES,
  bots: BOT_TABLES,
};
function run(state: GameState, ...actions: Action[]): GameState {
  let s = state;
  for (const a of actions) {
    const r = apply(s, a);
    if (!r.ok) throw new Error(`${a.type}: ${r.error}`);
    s = r.state;
  }
  return s;
}

describe("favour menus (M3.6)", () => {
  it("every service group and society has a menu at every price from 1 to 5, marked as an AI draft", () => {
    expect(FAVOURS_DRAFT).toBe("ai");
    for (const id of [...SERVICE_GROUPS.map((g) => g.id), ...SECRET_SOCIETIES.map((s) => s.id)]) {
      const menu = FAVOUR_MENUS[id];
      expect(menu, id).toBeDefined();
      expect(new Set(menu?.map((o) => o.cost))).toEqual(new Set([1, 2, 3, 4, 5]));
      for (const o of menu ?? []) expect(o.text.length).toBeLessThanOrEqual(300);
    }
  });

  it("finds a menu by the name a character stores, the id or the abbreviation", () => {
    expect(favourMenu("serviceGroup", "Internal Security")).toBe(FAVOUR_MENUS.intSec);
    expect(favourMenu("serviceGroup", "IntSec")).toBe(FAVOUR_MENUS.intSec);
    expect(favourMenu("secretSociety", "Death Leopard")).toBe(FAVOUR_MENUS.deathLeopard);
    expect(favourMenu("secretSociety", undefined)).toEqual([]);
  });

  it("a request picked from the menu carries its typical cost to the GM", () => {
    const s = run(createGameState("f"), { type: "createCharacter", by: gm, data: { ...blankCharacter("Ann"), owner: "p1" } });
    const pick = FAVOUR_MENUS.plc?.[0];
    const r = run(s, { type: "requestFavour", by: { kind: "player", playerId: "p1" }, characterId: "c1", source: "serviceGroup", request: pick?.text ?? "", typicalCost: pick?.cost ?? 1 });
    expect(r.favours[0]).toMatchObject({ request: pick?.text, typicalCost: 1 });
    expect(apply(s, { type: "requestFavour", by: { kind: "player", playerId: "p1" }, characterId: "c1", source: "serviceGroup", request: "x", typicalCost: 9 }).ok).toBe(false);
  });
});

describe("bots (M3.6)", () => {
  it("the tables are valid and marked as an AI draft; every bot role exists", () => {
    expect(BOT_DRAFT).toBe("ai");
    expect(validNpcTables(tables)).toBe(true);
    const ids = new Set(NPC_ROLES.map((r) => r.id));
    for (const id of Object.keys(BOT_KITS)) if (id !== "") expect(ids.has(id), id).toBe(true);
    expect(NPC_ROLES.filter((r) => r.bot === true).length).toBeGreaterThanOrEqual(20);
  });

  it("Random bot: bot lists, three different past lives, asimov state, no society or power", () => {
    let s = createGameState("b");
    for (let i = 0; i < 25; i++) s = run(s, { type: "generateNpc", by: gm, kind: "somebody", tables, bot: true });
    for (const n of s.npcs) {
      expect(n.bot).toBe(true);
      expect(BOT_TABLES.quirks).toContain(n.quirk);
      expect(BOT_TABLES.looks).toContain(n.look);
      expect(n.pastLives).toHaveLength(3);
      expect(new Set(n.pastLives).size).toBe(3);
      expect(BOT_TABLES.asimov).toContain(n.asimov);
      expect(n.society).toBeUndefined();
      expect(n.power).toBeUndefined();
    }
    // Re-rolling a bot's past lives draws from the bot table; a citizen has none.
    const bot = s.npcs[0]!;
    s = run(s, { type: "rerollNpcField", by: gm, npcId: bot.id, field: "pastLives", tables });
    expect(s.npcs[0]?.pastLives).toHaveLength(3);
    s = run(s, { type: "generateNpc", by: gm, kind: "somebody", tables, roleId: "clerk" });
    expect(s.npcs.at(-1)?.pastLives).toBeUndefined();
    expect(NPC_QUIRKS).toContain(s.npcs.at(-1)?.quirk);
  });
});

describe("Alpha Complex details (M3.6)", () => {
  it("every table is valid, unique and marked as an AI draft", () => {
    expect(DETAILS_DRAFT).toBe("ai");
    expect(new Set(DETAIL_TABLES.map((t) => t.id)).size).toBe(DETAIL_TABLES.length);
    for (const t of DETAIL_TABLES) {
      expect(validDetailTable(t), t.id).toBe(true);
      expect(new Set(t.entries).size, t.id).toBe(t.entries.length);
    }
  });

  it("rollDetail draws from the game RNG (same seed, same detail), is GM-only and keeps the last ten", () => {
    const table = DETAIL_TABLES[0]!;
    const a = run(createGameState("d"), { type: "rollDetail", by: gm, table });
    const b = run(createGameState("d"), { type: "rollDetail", by: gm, table });
    expect(a.details).toEqual(b.details);
    expect(table.entries).toContain(a.details[0]?.text);
    expect(apply(a, { type: "rollDetail", by: { kind: "player", playerId: "p" }, table }).ok).toBe(false);
    let s = a;
    for (let i = 0; i < 12; i++) s = run(s, { type: "rollDetail", by: gm, table });
    expect(s.details).toHaveLength(10);
    expect(migrateState({ ...a, schemaVersion: 10, details: undefined } as unknown as GameState).details).toEqual([]);
  });
});

describe("names (M3.6)", () => {
  it("about 250 or more", () => {
    expect(FIRST_NAMES.length).toBeGreaterThanOrEqual(250);
  });
});

import { describe, expect, it } from "vitest";
import { apply } from "./engine.js";
import type { NpcTables } from "./npc.js";
import { projectForPlayer } from "./project.js";
import { createGameState, type GameState } from "./state.js";
import type { Action } from "./types.js";

const gm = { kind: "gm" } as const;
const tables: NpcTables = {
  roles: [
    { id: "scrubot", name: "Scrubot", clearance: "red", bot: true, rooms: ["foodVats"] },
    { id: "vatWorker", name: "Vat worker", clearance: "infrared", group: "PLC", rooms: ["foodVats"] },
    { id: "guard", name: "IntSec guard", clearance: "yellow", group: "IntSec", rooms: ["intsecStation"] },
    { id: "citizen", name: "Passer-by", clearance: "infrared" },
  ],
  quirks: ["Hums."],
  looks: ["Tall."],
  plans: ["Go home.", "Get promoted."],
  quotes: ["Hello."],
  societies: ["PURGE"],
  powers: ["Charm"],
  kits: { PLC: ["Clipboard"], IntSec: ["Laser pistol"], "": ["Nothing much"] },
  names: ["Zed"],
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

describe("NPCs (pp. 48–53)", () => {
  it("Nobodies get quirk, look and plan; Somebodies get the lot, with a clone name and their group's kit", () => {
    const s = run(createGameState("npc"), { type: "generateNpc", by: gm, kind: "nobody", tables }, { type: "generateNpc", by: gm, kind: "somebody", tables, roomTypeId: "intsecStation" });
    const [nobody, somebody] = s.npcs;
    expect(nobody).toMatchObject({ id: "n1", kind: "nobody", quirk: "Hums.", look: "Tall.", role: "Passer-by", name: "Passer-by" });
    expect(nobody).not.toHaveProperty("society");
    expect(somebody).toMatchObject({ role: "IntSec guard", clearance: "yellow", society: "PURGE", power: "Charm", quote: "Hello.", gear: ["Laser pistol"] });
    expect(somebody?.name).toMatch(/^Zed-Y-[A-Z]{3}-\d$/);
  });

  it("roles fit the room; bots have designations and no society", () => {
    const s = run(createGameState("vats"), ...Array.from({ length: 12 }, (): Action => ({ type: "generateNpc", by: gm, kind: "somebody", tables, roomTypeId: "foodVats" })));
    expect(new Set(s.npcs.map((n) => n.roleId))).toEqual(new Set(["scrubot", "vatWorker"]));
    for (const bot of s.npcs.filter((n) => n.bot)) {
      expect(bot.name).toMatch(/^Scrubot [A-Z]-\d+$/);
      expect(bot).not.toHaveProperty("society");
    }
  });

  it("re-roll a field, edit, delete; GM-only and never in a player's view", () => {
    let s = run(createGameState("edit"), { type: "generateNpc", by: gm, kind: "nobody", tables, name: "Bob-R-XYZ-1" });
    expect(s.npcs[0]?.name).toBe("Bob-R-XYZ-1");
    s = run(s, { type: "editNpc", by: gm, npcId: "n1", patch: { plan: "Steal lunch." } });
    expect(s.npcs[0]?.plan).toBe("Steal lunch.");
    s = run(s, { type: "rerollNpcField", by: gm, npcId: "n1", field: "plan", tables });
    expect(["Go home.", "Get promoted."]).toContain(s.npcs[0]?.plan);
    expect(JSON.stringify(projectForPlayer(s, "p1"))).not.toContain("Bob-R-XYZ-1");
    expect(apply(s, { type: "generateNpc", by: { kind: "player", playerId: "p1" }, kind: "nobody", tables }).ok).toBe(false);
    expect(run(s, { type: "deleteNpc", by: gm, npcId: "n1" }).npcs).toEqual([]);
  });
});

import { describe, expect, it } from "vitest";
import { apply, createGameState, type GameState } from "@friend-computer/core";
import { combatAction, npcTables } from "./npc-view.js";

describe("NPC panel", () => {
  it("content tables are accepted; an NPC starts combat, then joins it", () => {
    let s: GameState = createGameState("n");
    const r = apply(s, { type: "generateNpc", by: { kind: "gm" }, kind: "somebody", tables: npcTables(), roomTypeId: "foodVats" });
    if (!r.ok) throw new Error(r.error);
    s = r.state;
    const npc = s.npcs[0]!;
    expect(["Vat worker", "Vat supervisor", "Scrubot"]).toContain(npc.role);
    const start = combatAction(s, npc);
    expect(start.type).toBe("startCombat");
    const c = apply(s, start);
    if (!c.ok) throw new Error(c.error);
    expect(combatAction(c.state, npc).type).toBe("addCombatant");
    expect(c.state.combat?.combatants[0]).toMatchObject({ name: npc.name, clearance: npc.clearance });
  });
});

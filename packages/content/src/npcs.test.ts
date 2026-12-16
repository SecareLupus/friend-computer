import { describe, expect, it } from "vitest";
import { validNpcTables } from "@friend-computer/core";
import { FIRST_NAMES, MUTANT_POWERS, NPC_DRAFT, NPC_KITS, NPC_LOOKS, NPC_PLANS, NPC_QUIRKS, NPC_QUOTES, NPC_ROLES, ROOM_TYPES, SECRET_SOCIETIES } from "./index.js";

describe("NPC content", () => {
  const tables = {
    roles: NPC_ROLES,
    quirks: NPC_QUIRKS,
    looks: NPC_LOOKS,
    plans: NPC_PLANS,
    quotes: NPC_QUOTES,
    societies: SECRET_SOCIETIES.map((s) => s.name),
    powers: MUTANT_POWERS.map((p) => p.name),
    kits: NPC_KITS,
    names: FIRST_NAMES,
  };

  it("is valid NPC tables, marked as an AI draft", () => {
    expect(validNpcTables(tables)).toBe(true);
    expect(NPC_DRAFT).toBe("ai");
  });

  it("roles name real room types, unique ids, and every group has a kit", () => {
    const rooms = new Set(ROOM_TYPES.map((r) => r.id));
    expect(new Set(NPC_ROLES.map((r) => r.id)).size).toBe(NPC_ROLES.length);
    for (const role of NPC_ROLES) for (const room of role.rooms ?? []) expect(rooms, `${role.id} → ${room}`).toContain(room);
    const groups = new Set(ROOM_TYPES.flatMap((r) => (r.group !== undefined ? [r.group] : [])));
    for (const g of groups) expect(NPC_KITS[g], g).toBeDefined();
    for (const role of NPC_ROLES) if (role.group !== undefined) expect(NPC_KITS[role.group], role.id).toBeDefined();
  });

  it("lists have no duplicates", () => {
    for (const list of [NPC_QUIRKS, NPC_LOOKS, NPC_PLANS, NPC_QUOTES]) expect(new Set(list).size).toBe(list.length);
  });
});

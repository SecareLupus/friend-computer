import { describe, expect, it } from "vitest";
import { EVENT_KINDS, isRandom, referencedRules, topicsOf, TRIGGERS, validEventPack } from "@friend-computer/core";
import { EVENTS_DRAFT, NPC_ROLES, PERFECT_EDITION_EVENTS, ROOM_TYPES } from "./index.js";

const INPUTS = new Set(["here", "citizen", "my_name", "objective", "sector_name", "place"]);

describe("event content (M2.5)", () => {
  const pack = PERFECT_EDITION_EVENTS;

  it("is a valid event pack, marked as an AI draft", () => {
    expect(validEventPack(pack)).toBe(true);
    expect(EVENTS_DRAFT).toBe("ai");
    for (const choices of Object.values(pack.grammar)) for (const c of choices) expect(c.ai).toBe(true);
  });

  it("every reference resolves: rules, inputs, room types, NPC roles", () => {
    const rooms = new Set(ROOM_TYPES.map((r) => r.id));
    const roles = new Set(NPC_ROLES.map((r) => r.id));
    const features = new Set(ROOM_TYPES.flatMap((r) => r.features ?? []));
    expect(new Set(pack.events.map((e) => e.id)).size).toBe(pack.events.length);
    for (const e of pack.events) {
      for (const name of [...referencedRules(e.gm), ...referencedRules(e.players ?? "")]) {
        const ok = Object.hasOwn(pack.grammar, name) || INPUTS.has(name) || (name.startsWith("place_") && rooms.has(name.slice(6)));
        expect(ok, `${e.id}: {${name}}`).toBe(true);
      }
      for (const r of e.rooms ?? []) expect(rooms, `${e.id} → ${r}`).toContain(r);
      if (e.npc !== undefined) expect(roles, `${e.id} → ${e.npc}`).toContain(e.npc);
      if (topicsOf(e).includes("delivery")) expect(e.gm, e.id).toContain("{objective}");
      else expect(e.gm, e.id).not.toContain("{objective}");
      // Features name ones some room type has.
      for (const f of e.features ?? []) expect(features, `${e.id} needs ${f}`).toContain(f);
    }
  });

  it("covers every hallway kind, ducts, every Must room and every kind", () => {
    for (const h of ["narrow", "standard", "busy", "concourse"] as const) expect(pack.events.filter((e) => e.halls?.includes(h)).length, h).toBeGreaterThanOrEqual(5);
    expect(pack.events.some((e) => e.ducts === true)).toBe(true);
    for (const r of ROOM_TYPES.filter((t) => t.tier === "must" && t.secret === "never")) expect(pack.events.some((e) => e.rooms?.includes(r.id)), r.id).toBe(true);
    for (const k of EVENT_KINDS) expect(pack.events.some((e) => e.kind === k && isRandom(e)), k).toBe(true);
    for (const topic of ["delivery", "beat_reveal", "beat_climax", ...Object.keys(TRIGGERS)]) expect(pack.events.filter((e) => topicsOf(e).includes(topic)).length, topic).toBeGreaterThanOrEqual(3);
    // Every feature some room has is used by at least one event, and vice versa.
    const used = new Set(pack.events.flatMap((e) => e.features ?? []));
    for (const f of new Set(ROOM_TYPES.flatMap((r) => r.features ?? []))) expect(used, f).toContain(f);
  });
});

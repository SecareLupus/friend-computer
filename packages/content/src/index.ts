// @friend-computer/content — paraphrased Perfect Edition mechanics data (D18).
import { ITEMS } from "./data/items.js";
import type { CatalogueItem } from "./types.js";

export * from "./types.js";
export { SERVICE_GROUPS } from "./data/service-groups.js";
export { SECRET_SOCIETIES } from "./data/secret-societies.js";
export { MUTANT_POWERS } from "./data/mutant-powers.js";
export { ITEMS } from "./data/items.js";
export { FIRST_NAMES } from "./data/names.js";
export { BUTTON_IDEAS } from "./data/buttons.js";
export { ROOM_TYPES, SECTOR_PRESETS } from "./data/rooms.js";
export { PERFECT_EDITION_MISSIONS } from "./data/missions.js";
export { CONSEQUENCES, CONSEQUENCES_DRAFT, type Consequence, type ConsequenceEffect } from "./data/consequences.js";
export { EVENT_GRAMMAR, EVENTS_DRAFT, PERFECT_EDITION_EVENTS } from "./data/events.js";
export { NPC_DRAFT, NPC_KITS, NPC_LOOKS, NPC_PLANS, NPC_QUIRKS, NPC_QUOTES, NPC_ROLES } from "./data/npcs.js";
export { BOT_ASIMOV, BOT_DRAFT, BOT_KITS, BOT_LOOKS, BOT_MODELS, BOT_PLANS, BOT_QUIRKS, BOT_QUOTES, BOT_TABLES } from "./data/bots.js";
export { FAVOUR_MENUS, FAVOURS_DRAFT, favourMenu, type FavourOption } from "./data/favours.js";
export { DETAIL_TABLES, DETAILS_DRAFT } from "./data/details.js";
export { importSmgPack, SMG_AI_CHOICES, sectionsFromTemplate } from "./smg.js";
export { EXPECTED_COUNTS, validateContent, type ContentSet } from "./validate.js";

/** Looks up a catalogue item by id; undefined if there is none. */
export function catalogueItem(id: string): CatalogueItem | undefined {
  return ITEMS.find((i) => i.id === id);
}

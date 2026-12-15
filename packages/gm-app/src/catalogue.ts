import { catalogueItem, ITEM_CATEGORIES, ITEMS, type CatalogueItem } from "@friend-computer/content";
import { isIllegal, type Character, type GearItem } from "@friend-computer/core";
import { h } from "./dom.js";

/** The gear-textarea line for a catalogue item (see parseGearLines). */
export function catalogueLine(item: CatalogueItem): string {
  const types = item.kind === "weapon" ? item.damageType : item.kind === "armour" ? item.protects?.join(",") : undefined;
  return [item.name, String(item.level), types ? `${item.kind}:${types}` : item.kind, item.clearance, `#${item.id}`].join(" | ");
}

/** Success and Treason effects (pp. 29, 37) of the items declared on a roll, for the GM to apply. */
export function itemEffects(gear: readonly GearItem[]): { name: string; success?: string; treason?: string }[] {
  return gear.flatMap((g) => {
    const item = g.catalogueId !== undefined ? catalogueItem(g.catalogueId) : undefined;
    if (!item || (item.successEffect === undefined && item.treasonEffect === undefined)) return [];
    return [{ name: g.name, ...(item.successEffect !== undefined && { success: item.successEffect }), ...(item.treasonEffect !== undefined && { treason: item.treasonEffect }) }];
  });
}

/** Items the character carries illegally (pp. 17, 37). Assigned gear is legal unless "treason". */
export function illegalItems(c: Character): GearItem[] {
  return [...c.gear.filter((g) => isIllegal(g, c, true)), ...c.secret.treasonousGear.filter((g) => isIllegal(g, c, false))];
}

/** A catalogue picker that appends the chosen item's line to a gear textarea. */
export function cataloguePicker(target: HTMLTextAreaElement): HTMLElement {
  const select = h(
    "select",
    { "aria-label": "Catalogue item" },
    h("option", { value: "" }, "— add from catalogue —"),
    ...ITEM_CATEGORIES.map((cat) =>
      h("optgroup", { label: cat }, ...ITEMS.filter((i) => i.category === cat).map((i) => h("option", { value: i.id }, `${i.name} (Lvl ${String(i.level)}, ${i.clearance})`))),
    ),
  );
  select.addEventListener("change", () => {
    const item = catalogueItem(select.value);
    if (!item) return;
    target.value = target.value.trim() === "" ? catalogueLine(item) : `${target.value.replace(/\s+$/, "")}\n${catalogueLine(item)}`;
    select.value = "";
  });
  return select;
}

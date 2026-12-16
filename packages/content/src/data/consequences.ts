/**
 * The consequence table (M3, D24). A failed roll gives one consequence per missing success,
 * of the GM's choosing (p28); the book's examples are an XP fine, a Treason Star and wounds.
 * This is the table the console offers; rows with an effect apply through the existing
 * actions, the rest are for the GM to narrate. Labels are ours (AI draft).
 */
export const CONSEQUENCES_DRAFT = "ai" as const;

export type ConsequenceEffect =
  | { readonly kind: "wound" }
  | { readonly kind: "treason"; readonly delta: number }
  | { readonly kind: "xp"; readonly delta: number }
  | { readonly kind: "moxie"; readonly delta: number }
  | { readonly kind: "correction"; readonly correction: "warning" | "fine" | "prescription" | "throttling" };

export interface Consequence {
  readonly id: string;
  readonly label: string;
  readonly effect?: ConsequenceEffect;
}

export const CONSEQUENCES: readonly Consequence[] = [
  { id: "wound", label: "A wound (one step worse)", effect: { kind: "wound" } },
  { id: "flag", label: "A Treason Star", effect: { kind: "treason", delta: 1 } },
  { id: "fine50", label: "An XP fine of 50", effect: { kind: "xp", delta: -50 } },
  { id: "fine100", label: "An XP fine of 100", effect: { kind: "xp", delta: -100 } },
  { id: "moxie", label: "Lose 1 Moxie (rattled)", effect: { kind: "moxie", delta: -1 } },
  { id: "warning", label: "A formal warning from The Computer", effect: { kind: "correction", correction: "warning" } },
  { id: "prescription", label: "A mandatory prescription", effect: { kind: "correction", correction: "prescription" } },
  { id: "gearBroken", label: "Gear breaks: the item used is ruined" },
  { id: "gearLost", label: "Gear is dropped, confiscated or stolen" },
  { id: "teammate", label: "A teammate takes the hit instead (they get the wound or the blame)" },
  { id: "noticed", label: "Someone important noticed: an NPC now has a grudge" },
  { id: "position", label: "A worse position: cornered, separated, exposed or late" },
  { id: "mess", label: "Collateral damage: Computer property is broken, and it's on record" },
];

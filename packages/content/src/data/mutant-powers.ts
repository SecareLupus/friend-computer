import type { MutantPower } from "../types.js";

/**
 * The sixteen mutant powers (list pp. 44–45). All are selectable at creation. The p23 creation
 * table lists only fifteen: it leaves out Levitation, which we treat as an oversight (ruling,
 * Desmond 2026-12-14).
 *
 * Summaries are our own one-line mechanical descriptions (D18), drafts pending human rewrite.
 */
export const MUTANT_POWERS: readonly MutantPower[] = [
  {
    id: "adrenalinControl",
    name: "Adrenalin Control",
    summary: "Briefly raises the user's strength and agility for physical feats.",
    draft: "ai",
    pages: [23, 44],
  },
  {
    id: "cloneEmpathy",
    name: "Clone Empathy",
    summary: "Makes clones near the user friendlier and more trusting toward them.",
    draft: "ai",
    pages: [23, 44],
  },
  {
    id: "corrode",
    name: "Corrode",
    summary: "Quickly degrades or ruins a targeted object.",
    draft: "ai",
    pages: [23, 44],
  },
  {
    id: "cryokinesis",
    name: "Cryokinesis",
    summary: "Drops the temperature at a target, freezing objects or chilling people.",
    draft: "ai",
    pages: [23, 44],
  },
  {
    id: "electroshock",
    name: "Electroshock",
    summary: "Discharges electricity into a clone, bot or machine.",
    draft: "ai",
    pages: [23, 44],
  },
  {
    id: "forceField",
    name: "Force Field",
    summary: "Surrounds the user with an unseen barrier that blocks harm.",
    draft: "ai",
    pages: [23, 44],
  },
  {
    id: "hypersenses",
    name: "Hypersenses",
    summary: "Sharpens all of the user's senses to pick up fine or hidden detail.",
    draft: "ai",
    pages: [23, 44],
  },
  {
    id: "invisibility",
    name: "Invisibility",
    summary: "Hides the user and carried gear from sight, though they can still be hit.",
    draft: "ai",
    pages: [23, 44],
  },
  {
    id: "levitation",
    name: "Levitation",
    summary: "Lifts the user vertically, carrying more with more Moxie spent.",
    draft: "ai",
    pages: [44],
  },
  {
    id: "machineEmpathy",
    name: "Machine Empathy",
    summary: "Makes bots and AIs like and trust the user; trying it on The Computer is very risky.",
    draft: "ai",
    pages: [23, 44],
  },
  {
    id: "mentalBlast",
    name: "Mental Blast",
    summary: "Hits a target's mind at range with a damaging psychic attack.",
    draft: "ai",
    pages: [23, 44],
  },
  {
    id: "pyrokinesis",
    name: "Pyrokinesis",
    summary: "Sets nearby flammable material alight without touching it.",
    draft: "ai",
    pages: [23, 44],
  },
  {
    id: "telekinesis",
    name: "Telekinesis",
    summary: "Pushes or lifts small objects remotely with the mind.",
    draft: "ai",
    pages: [23, 44],
  },
  {
    id: "telepathy",
    name: "Telepathy",
    summary: "Lets the user hear another clone's thoughts or slip a short thought into their head.",
    draft: "ai",
    pages: [23, 44],
  },
  {
    id: "teleport",
    name: "Teleport",
    summary: "Moves the user instantly to another spot, even past solid obstacles.",
    draft: "ai",
    pages: [23, 45],
  },
  {
    id: "xRayVision",
    name: "X-ray Vision",
    summary: "Lets the user look through walls, bodies and other solid objects.",
    draft: "ai",
    pages: [23, 45],
  },
];

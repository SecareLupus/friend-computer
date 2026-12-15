import type { SecretSociety } from "../types.js";

/**
 * The twelve secret societies (p22 table; chapter pp. 93–104).
 *
 * Reconstructed from text extraction, where each row's +2 cell sits above the row label and the
 * -2 cell below. The PURGE row matches the p21 worked example (+2 Demolition, -2 Stealth). Each
 * Skill appears at most once as a bonus and once as a penalty across the table, which supports
 * the row pairing. The table writes "Demolitions"; the Skill is Demolition. The p22 note that
 * there is no Illuminati society is a joke, not a thirteenth entry.
 */
export const SECRET_SOCIETIES: readonly SecretSociety[] = [
  { id: "antimutant", name: "Antimutant", plusSkill: "intimidate", minusSkill: "bluff", pages: [22, 93] },
  { id: "communists", name: "Communists", plusSkill: "stealth", minusSkill: "charm", pages: [22, 94] },
  { id: "corporeMetal", name: "Corpore Metal", plusSkill: "program", minusSkill: "psychology", pages: [22, 95] },
  { id: "deathLeopard", name: "Death Leopard", plusSkill: "throw", minusSkill: "engineer", pages: [22, 96] },
  { id: "fcccp", name: "First Church of Christ Computer Programmer", plusSkill: "psychology", minusSkill: "science", pages: [22, 97] },
  { id: "frankensteinDestroyers", name: "Frankenstein Destroyers", plusSkill: "melee", minusSkill: "program", pages: [22, 98] },
  { id: "freeEnterprise", name: "Free Enterprise", plusSkill: "bluff", minusSkill: "bureaucracy", pages: [22, 98] },
  { id: "haxxor", name: "Haxxor", plusSkill: "operate", minusSkill: "melee", pages: [22, 99] },
  { id: "psion", name: "Psion", plusSkill: "science", minusSkill: "athletics", pages: [22, 100] },
  { id: "purge", name: "PURGE", plusSkill: "demolition", minusSkill: "stealth", pages: [21, 22, 101] },
  { id: "romantics", name: "Romantics", plusSkill: "bureaucracy", minusSkill: "intimidate", pages: [22, 102] },
  { id: "sierraClub", name: "Sierra Club", plusSkill: "athletics", minusSkill: "alphaComplex", pages: [22, 103] },
];

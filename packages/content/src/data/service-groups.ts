import type { ServiceGroup } from "../types.js";

/**
 * The eight service groups (p16 list; modifiers from the p22 table; chapter pp. 84–93).
 *
 * The p22 table was reconstructed from text extraction, where each row's two Skill cells sit
 * above and below the row label. Notes:
 * - Armed Forces: the p21 worked example says -1 Science and -1 Charm, but the p22 table gives
 *   -1 Science and -1 Stealth. We follow the table.
 * - ERRATUM (our ruling, Desmond 2026-12-14; no published errata found): the printed table
 *   gives -1 Operate to both CPU and R&D and -1 Bureaucracy to no one. Everywhere else the
 *   -1 cells cover all 16 Skills exactly once, so one Operate is a misprint for Bureaucracy.
 *   It is R&D's: CPU runs the bureaucracy, so a CPU penalty to Bureaucracy makes no sense,
 *   while researchers who skip the paperwork fit. The book prints R&D as -1 Operate.
 * - The table writes "Demolitions"; the Skill is Demolition.
 */
export const SERVICE_GROUPS: readonly ServiceGroup[] = [
  { id: "armedForces", name: "Armed Forces", abbreviation: "Armed Forces", stat: "violence", minusSkills: ["science", "stealth"], pages: [22, 84] },
  { id: "cpu", name: "Central Processing Unit", abbreviation: "CPU", stat: "brains", minusSkills: ["guns", "operate"], pages: [22, 86] },
  {
    id: "hpdmc",
    name: "Housing Preservation and Development & Mind Control",
    abbreviation: "HPD&MC",
    stat: "chutzpah",
    minusSkills: ["throw", "intimidate"],
    pages: [22, 87],
  },
  { id: "intSec", name: "Internal Security", abbreviation: "IntSec", stat: "violence", minusSkills: ["engineer", "charm"], pages: [22, 88] },
  {
    id: "plc",
    name: "Production, Logistics and Commissary",
    abbreviation: "PLC",
    stat: "chutzpah",
    minusSkills: ["athletics", "program"],
    pages: [22, 90],
  },
  {
    id: "powerServices",
    name: "Power Services",
    abbreviation: "PowerServ",
    stat: "mechanics",
    minusSkills: ["melee", "demolition"],
    pages: [22, 89],
  },
  { id: "rnd", name: "Research & Design", abbreviation: "R&D", stat: "brains", minusSkills: ["bureaucracy", "alphaComplex"], pages: [22, 91] },
  {
    id: "techServices",
    name: "Technical Services",
    abbreviation: "TechServ",
    stat: "mechanics",
    minusSkills: ["psychology", "bluff"],
    pages: [22, 92],
  },
];

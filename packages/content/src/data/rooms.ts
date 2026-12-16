import type { RoomType, SectorPreset } from "@friend-computer/core";

/**
 * Room types for a self-sufficient sector (D22). Pages cite where the book mentions such a
 * place (pp. 60–65 describe sectors); everything else is our extrapolation. Sizes are side
 * lengths in 1.5 m squares. `serves` (full scale) is our capacity estimate: one room per
 * that many citizens.
 */
type Entry = RoomType & { readonly pages?: readonly number[] };

const room = (e: Entry): Entry => e;

export const ROOM_TYPES: readonly Entry[] = [
  // Must
  room({ id: "foodVats", name: "Food vats", tier: "must", clearance: "red", group: "PLC", size: [14, 22], vent: true, secret: "never", hub: true, serves: { citizens: 1500 }, pages: [63, 64], features: ["vats", "machinery", "crowd"] }),
  room({ id: "cloningFacility", name: "Cloning facility", tier: "must", clearance: "red", group: "R&D", size: [12, 18], vent: true, secret: "never", serves: { citizens: 2500 }, pages: [64], features: ["clones", "machinery", "cameras"] }),
  room({ id: "infraredHousing", name: "Infrared mass housing", tier: "must", clearance: "infrared", size: [14, 22], count: [1, 2], vent: true, secret: "never", hub: true, serves: { citizens: 400, clearances: ["infrared"] }, pages: [63], features: ["crowd"] }),
  room({ id: "redDormitory", name: "Red dormitory", tier: "must", clearance: "red", size: [6, 9], count: [2, 4], vent: true, secret: "never", serves: { citizens: 30, clearances: ["red"] }, pages: [63], features: ["crowd"] }),
  room({ id: "powerSubstation", name: "Power substation", tier: "must", clearance: "orange", group: "Power", size: [8, 12], vent: true, secret: "never", deadzone: 0.15 , serves: { citizens: 2000 }, features: ["machinery"] }),
  room({ id: "lifeSupport", name: "Air and water recycling", tier: "must", clearance: "orange", group: "Tech", size: [8, 14], vent: true, secret: "never", deadzone: 0.15, serves: { citizens: 1500 }, pages: [63], features: ["machinery", "water"] }),
  room({ id: "wasteProcessing", name: "Waste processing", tier: "must", clearance: "red", group: "Tech", size: [8, 14], vent: true, secret: "never", deadzone: 0.3, serves: { citizens: 2000 }, pages: [63], features: ["machinery", "water"] }),
  room({ id: "transtubeStation", name: "Transtube station", tier: "must", clearance: "red", group: "Tech", size: [10, 16], vent: true, secret: "never", hub: true, link: "transtube", serves: { citizens: 2500 }, pages: [65], features: ["crowd", "machinery"] }),
  room({ id: "intsecStation", name: "IntSec station", tier: "must", clearance: "orange", group: "IntSec", size: [7, 10], vent: false, secret: "never", deadzone: 0, serves: { citizens: 2000 }, pages: [65], features: ["cameras", "records"] }),
  room({ id: "confessionBooths", name: "Confession booths", tier: "must", clearance: "red", group: "CPU", size: [3, 5], count: [1, 3], vent: false, secret: "never", deadzone: 0 , serves: { citizens: 500 }, features: ["cameras"] }),
  room({ id: "supplyDepot", name: "Supply depot", tier: "must", clearance: "red", group: "PLC", size: [8, 12], vent: true, secret: "never" , serves: { citizens: 1500 }, features: ["records"] }),
  room({ id: "medicalBay", name: "Medical bay", tier: "must", clearance: "red", group: "R&D", size: [7, 10], vent: true, secret: "never", serves: { citizens: 1000 }, pages: [34], features: ["bots"] }),
  room({ id: "volunteerCentre", name: "Volunteer centre", tier: "must", clearance: "red", group: "HPD&MC", size: [6, 9], vent: true, secret: "never", serves: { citizens: 2500 }, pages: [65], features: ["records", "crowd"] }),
  room({ id: "sectorBulkhead", name: "Sector bulkhead checkpoint", tier: "must", clearance: "red", group: "Armed Forces", size: [6, 10], vent: false, secret: "never", hub: true, link: "bulkhead", pages: [64], features: ["cameras"] }),
  // Should
  room({ id: "messHall", name: "Mess hall", tier: "should", clearance: "red", group: "PLC", size: [10, 16], vent: true, secret: "never", hub: true , serves: { citizens: 500, clearances: ["infrared", "red", "orange"] }, features: ["crowd", "vats"] }),
  room({ id: "recreationCentre", name: "Recreation centre", tier: "should", clearance: "red", group: "HPD&MC", size: [10, 16], vent: true, secret: "never", hub: true, serves: { citizens: 1500 }, pages: [64], features: ["crowd"] }),
  room({ id: "mall", name: "Mall", tier: "should", clearance: "red", group: "PLC", size: [12, 18], vent: true, secret: "never", hub: true, serves: { citizens: 2500 }, pages: [65], features: ["crowd", "cameras"] }),
  room({ id: "orangeQuarters", name: "Orange quarters", tier: "should", clearance: "orange", size: [6, 9], count: [1, 2], vent: true, secret: "never", serves: { citizens: 20, clearances: ["orange"] }, pages: [63] }),
  room({ id: "barracks", name: "Armed Forces barracks", tier: "should", clearance: "red", group: "Armed Forces", size: [8, 12], vent: true, secret: "never", deadzone: 0 , serves: { citizens: 2500 }, features: ["crowd"] }),
  room({ id: "botMaintenance", name: "Bot maintenance", tier: "should", clearance: "red", group: "Tech", size: [8, 12], vent: true, secret: "never" , serves: { citizens: 2500 }, features: ["bots", "machinery"] }),
  room({ id: "researchLab", name: "R&D lab", tier: "should", clearance: "orange", group: "R&D", size: [7, 11], vent: true, secret: "never" , serves: { citizens: 2500 }, features: ["machinery"] }),
  room({ id: "vidshowStudio", name: "Vidshow studio", tier: "should", clearance: "orange", group: "HPD&MC", size: [8, 12], vent: true, secret: "never" , serves: { citizens: 5000 }, features: ["cameras"] }),
  room({ id: "briefingRoom", name: "Troubleshooter briefing room", tier: "should", clearance: "red", group: "Armed Forces", size: [5, 7], vent: true, secret: "never", deadzone: 0 , serves: { citizens: 2500 }, features: ["cameras"] }),
  room({ id: "equipmentIssue", name: "Equipment issue", tier: "should", clearance: "red", group: "R&D", size: [5, 8], vent: true, secret: "never" , serves: { citizens: 2500 }, features: ["records"] }),
  room({ id: "hygieneBlock", name: "Hygiene block", tier: "should", clearance: "red", group: "Tech", size: [5, 8], vent: true, secret: "never", deadzone: 0.2 , serves: { citizens: 300 }, features: ["water"] }),
  room({ id: "autocarGarage", name: "Autocar garage", tier: "should", clearance: "red", group: "Tech", size: [10, 16], vent: true, secret: "never", hub: true, serves: { citizens: 2500 }, pages: [65], features: ["bots", "machinery"] }),
  room({ id: "liftLobby", name: "Lift lobby", tier: "should", clearance: "red", group: "Tech", size: [4, 6], vent: false, secret: "never", link: "lift" , serves: { citizens: 1500 }, features: ["machinery"] }),
  // Might
  room({ id: "yellowQuarters", name: "Yellow quarters", tier: "might", clearance: "yellow", size: [6, 9], vent: true, secret: "never", serves: { citizens: 10, clearances: ["yellow"] }, pages: [63] }),
  room({ id: "hydroponics", name: "Hydroponics farm", tier: "might", clearance: "red", group: "PLC", size: [10, 16], vent: true, secret: "never" , serves: { citizens: 2500 }, features: ["vats", "water"] }),
  room({ id: "recordsArchive", name: "Records archive", tier: "might", clearance: "orange", group: "CPU", size: [7, 10], vent: true, secret: "never" , serves: { citizens: 5000 }, features: ["records"] }),
  room({ id: "reeducationCentre", name: "Re-education centre", tier: "might", clearance: "red", group: "IntSec", size: [8, 12], vent: false, secret: "never", deadzone: 0, serves: { citizens: 5000 }, pages: [46], features: ["cameras"] }),
  room({ id: "detentionCells", name: "Detention cells", tier: "might", clearance: "red", group: "IntSec", size: [6, 10], vent: false, secret: "never", deadzone: 0 , serves: { citizens: 2500 }, features: ["cameras"] }),
  room({ id: "funballArena", name: "Funball arena", tier: "might", clearance: "red", group: "HPD&MC", size: [16, 24], vent: true, secret: "never", hub: true, serves: { citizens: 10000 }, pages: [64], features: ["crowd", "cameras"] }),
  room({ id: "flybotHangar", name: "Flybot hangar", tier: "might", clearance: "orange", group: "Tech", size: [12, 18], vent: true, secret: "never", serves: { citizens: 5000 }, pages: [65], features: ["bots", "machinery"] }),
  room({ id: "botFactory", name: "Bot factory", tier: "might", clearance: "orange", group: "Tech", size: [12, 18], vent: true, secret: "never" , serves: { citizens: 5000 }, features: ["bots", "machinery"] }),
  room({ id: "constructionZone", name: "Construction zone", tier: "might", clearance: "red", group: "Tech", size: [10, 16], vent: true, secret: "never", deadzone: 0.4, serves: { citizens: 5000 }, pages: [60], features: ["machinery"] }),
  // Rarely
  room({ id: "greenApartments", name: "Green apartments", tier: "rarely", clearance: "green", size: [6, 9], vent: true, secret: "never", serves: { citizens: 6, clearances: ["green"] }, pages: [63] }),
  room({ id: "blueSuites", name: "Blue suites", tier: "rarely", clearance: "blue", size: [6, 9], vent: true, secret: "never", serves: { citizens: 4, clearances: ["blue"] }, pages: [63] }),
  room({ id: "indigoHighRise", name: "Indigo high-rise", tier: "rarely", clearance: "indigo", size: [8, 12], vent: true, secret: "never", serves: { citizens: 15, clearances: ["indigo"] }, pages: [64] }),
  room({ id: "violetEstate", name: "Violet estate", tier: "rarely", clearance: "violet", size: [12, 18], vent: true, secret: "never", serves: { citizens: 4, clearances: ["violet"] }, pages: [64] }),
  room({ id: "abandonedRuin", name: "Abandoned ruin", tier: "rarely", clearance: "red", size: [8, 14], vent: true, secret: "sometimes", deadzone: 0.7, pages: [60] }),
  room({ id: "underplexAccess", name: "Underplex access", tier: "rarely", clearance: "red", size: [4, 6], vent: true, secret: "sometimes", deadzone: 0.6, pages: [65, 105], features: ["water"] }),
  room({ id: "blackSite", name: "Black-site prison", tier: "rarely", clearance: "ultraviolet", group: "IntSec", size: [8, 12], vent: false, secret: "sometimes", deadzone: 0.5, pages: [64] }),
  room({ id: "societyMeetingRoom", name: "Secret society meeting room", tier: "rarely", clearance: "red", size: [5, 8], vent: true, secret: "always", deadzone: 0.9 }),
  room({ id: "treasonStash", name: "Treason stash", tier: "rarely", clearance: "red", size: [3, 5], vent: true, secret: "always", deadzone: 0.9 }),
  room({ id: "relicStore", name: "Old Reckoning relic store", tier: "rarely", clearance: "red", size: [5, 8], vent: true, secret: "sometimes", deadzone: 0.5 }),
  room({ id: "outdoorsAirlock", name: "Outdoors airlock", tier: "rarely", clearance: "orange", size: [4, 6], vent: false, secret: "never" }),
  room({ id: "computerCoreNode", name: "Computer core node", tier: "rarely", clearance: "ultraviolet", group: "CPU", size: [6, 9], vent: true, secret: "never", deadzone: 0, features: ["machinery", "cameras"] }),
];

/** Sector presets (D22, p64). The default is a sector Red Troubleshooters get sent to. */
export const SECTOR_PRESETS: readonly SectorPreset[] = [
  {
    id: "redAccess",
    name: "Ordinary sector (Red access)",
    tiers: { indigoHighRise: "never", violetEstate: "never" },
    // High-clearance citizens are rarer where Reds get sent (D22).
    population: { infrared: 0.82, red: 0.12, orange: 0.045, yellow: 0.012, green: 0.002, blue: 0.001 },
  },
  {
    id: "highClearance",
    name: "Higher-clearance sector",
    tiers: { yellowQuarters: "should", greenApartments: "should", blueSuites: "might", indigoHighRise: "might", violetEstate: "rarely", infraredHousing: "should" },
    counts: { redDormitory: [1, 1], greenApartments: [1, 3] },
    population: { infrared: 0.55, red: 0.15, orange: 0.12, yellow: 0.08, green: 0.05, blue: 0.03, indigo: 0.015, violet: 0.005 },
  },
  {
    id: "foodProduction",
    name: "Food production sector",
    tiers: { hydroponics: "must", mall: "might", funballArena: "rarely", indigoHighRise: "never", violetEstate: "never" },
    counts: { foodVats: [2, 4], hydroponics: [1, 3] },
  },
  {
    id: "blackSite",
    name: "Black site",
    tiers: { blackSite: "must", detentionCells: "must", reeducationCentre: "should", mall: "never", recreationCentre: "might", funballArena: "never", indigoHighRise: "never", violetEstate: "never" },
    counts: { detentionCells: [1, 3] },
  },
];

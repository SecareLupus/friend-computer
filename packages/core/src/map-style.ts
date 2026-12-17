import { CLEARANCES, type Clearance } from "./character.js";

/**
 * How maps and tokens look (M3.6): no tile art, just shapes, colours and patterns. One
 * definition, used by the console's SVG maps and by the VTT (which ships the same SVGs as
 * files). Rooms are filled with a dark tone of their clearance's colour and outlined in the
 * colour itself; the service group that runs a room adds a pattern over the fill.
 */

export interface ClearanceColour {
  /** The clearance's colour: outlines, token rings, pattern lines. */
  readonly main: string;
  /** A dark tone of it: room fills, so white labels stay readable. */
  readonly dark: string;
}

export const CLEARANCE_COLOURS: Readonly<Record<Clearance, ClearanceColour>> = {
  infrared: { main: "#8a3a3a", dark: "#241414" },
  red: { main: "#d63c3c", dark: "#4a1818" },
  orange: { main: "#e8833a", dark: "#4d2c12" },
  yellow: { main: "#e6c84a", dark: "#4a4014" },
  green: { main: "#4caf62", dark: "#163d20" },
  blue: { main: "#4a86d9", dark: "#162a47" },
  indigo: { main: "#7a6be0", dark: "#221d47" },
  violet: { main: "#b05fd6", dark: "#351d47" },
  ultraviolet: { main: "#e8e4f5", dark: "#3b3946" },
};

export const HALL_COLOUR = "#3a3a3a";

export const PATTERN_IDS = ["chevrons", "grid", "dots", "crosshatch", "stripes", "zigzag", "rings", "bars"] as const;
export type PatternId = (typeof PATTERN_IDS)[number];

/** Each service group (as room tables name them) and its pattern. Unlisted: no pattern. */
export const GROUP_PATTERNS: Readonly<Record<string, PatternId>> = {
  "Armed Forces": "chevrons",
  CPU: "grid",
  "HPD&MC": "dots",
  IntSec: "crosshatch",
  PLC: "stripes",
  Power: "zigzag",
  "R&D": "rings",
  Tech: "bars",
};

/** Service group names as the rooms table writes them, for the legend. */
export const GROUP_LABELS: Readonly<Record<string, string>> = {
  "Armed Forces": "Armed Forces",
  CPU: "CPU",
  "HPD&MC": "HPD&MC",
  IntSec: "IntSec",
  PLC: "PLC",
  Power: "Power Services",
  "R&D": "R&D",
  Tech: "Tech Services",
};

/** The size of one pattern tile, in its own units. */
export const PATTERN_TILE = 32;

/** One pattern tile's shapes, white lines on transparent (the renderer tints or recolours them). */
const BODIES: Readonly<Record<PatternId, string>> = {
  chevrons: '<path d="M0 22 L16 10 L32 22" fill="none" stroke="#fff" stroke-width="3"/>',
  grid: '<path d="M0 0.5 H32 M0.5 0 V32" fill="none" stroke="#fff" stroke-width="2"/>',
  dots: '<circle cx="8" cy="8" r="3" fill="#fff"/><circle cx="24" cy="24" r="3" fill="#fff"/>',
  crosshatch: '<path d="M0 0 L32 32 M32 0 L0 32" fill="none" stroke="#fff" stroke-width="2"/>',
  stripes: '<path d="M-8 8 L8 -8 M0 32 L32 0 M24 40 L40 24" fill="none" stroke="#fff" stroke-width="3"/>',
  zigzag: '<path d="M0 16 L8 8 L16 16 L24 8 L32 16" fill="none" stroke="#fff" stroke-width="3"/>',
  rings: '<circle cx="16" cy="16" r="8" fill="none" stroke="#fff" stroke-width="2.5"/>',
  bars: '<path d="M0 8 H32 M0 24 H32" fill="none" stroke="#fff" stroke-width="3"/>',
};

/** A pattern tile's inner SVG, for an inline <pattern> (console). */
export function patternBody(id: PatternId): string {
  return BODIES[id];
}

/** A pattern tile as a standalone SVG file (VTT texture). */
export function patternSvg(id: PatternId): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${String(PATTERN_TILE)}" height="${String(PATTERN_TILE)}" viewBox="0 0 ${String(PATTERN_TILE)} ${String(PATTERN_TILE)}">${BODIES[id]}</svg>\n`;
}

export interface RoomStyle {
  readonly fill: string;
  readonly stroke: string;
  readonly pattern?: PatternId;
}

export function roomStyle(room: { readonly clearance: Clearance; readonly group?: string }): RoomStyle {
  const c = CLEARANCE_COLOURS[room.clearance] ?? CLEARANCE_COLOURS.red;
  const pattern = room.group !== undefined ? GROUP_PATTERNS[room.group] : undefined;
  return { fill: c.dark, stroke: c.main, ...(pattern !== undefined && { pattern }) };
}

/**
 * A token badge (VTT): a disc in the clearance's dark tone, ringed in its colour, with a clone
 * silhouette, or a bot's head and antenna. Our own simple drawing.
 */
export function tokenSvg(clearance: Clearance, bot = false): string {
  const c = CLEARANCE_COLOURS[clearance];
  const figure = bot
    ? `<rect x="70" y="78" width="116" height="92" rx="14" fill="${c.main}"/><circle cx="104" cy="120" r="12" fill="${c.dark}"/><circle cx="152" cy="120" r="12" fill="${c.dark}"/><path d="M128 78 V50" stroke="${c.main}" stroke-width="8"/><circle cx="128" cy="44" r="10" fill="${c.main}"/><rect x="88" y="180" width="80" height="30" rx="8" fill="${c.main}"/>`
    : `<circle cx="128" cy="96" r="38" fill="${c.main}"/><path d="M58 208 C58 150 198 150 198 208 Z" fill="${c.main}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256"><circle cx="128" cy="128" r="120" fill="${c.dark}" stroke="${c.main}" stroke-width="14"/>${figure}</svg>\n`;
}

/** Every token file the VTT ships: one per clearance, and a bot. */
export const TOKEN_FILES: readonly { readonly name: string; readonly svg: string }[] = [
  ...CLEARANCES.map((c) => ({ name: `${c}.svg`, svg: tokenSvg(c) })),
  { name: "bot.svg", svg: tokenSvg("red", true) },
];

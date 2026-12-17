import { markerAt, openEvent } from "./events-view.js";
import { ROOM_TYPES, SECTOR_PRESETS } from "@friend-computer/content";
import {
  CLEARANCE_COLOURS,
  CLEARANCES,
  floorWalls,
  GROUP_LABELS,
  GROUP_PATTERNS,
  MAX_POPULATION,
  patternBody,
  PATTERN_TILE,
  roomStyle,
  type Clearance,
  type PatternId,
  MIN_POPULATION,
  publicFloor,
  secretIds,
  SQUARE_METRES,
  type Action,
  type EventCard,
  type Floor,
  type GameState,
  type MapTables,
  type Room,
  type Sector,
} from "@friend-computer/core";
import { h, options } from "./dom.js";
import { handSectorControls, roomEditor, roomListEditor } from "./room-list-view.js";
import { gridEditor, gridOpen, openGrid } from "./grid-editor.js";

/** The console's Sector panel (D22): generate, move, re-roll with locks, reveal secrets. */

const GM = { kind: "gm" } as const;
const SVG = "http://www.w3.org/2000/svg";
const CELL = 6;

/** UI state that survives re-renders. */
const ui = { presetId: SECTOR_PRESETS[0]?.id ?? "", selected: "", playersView: false, fullScale: false, population: 5000 };

export function mapTables(presetId: string): MapTables {
  const preset = SECTOR_PRESETS.find((p) => p.id === presetId);
  return { roomTypes: ROOM_TYPES, ...(preset !== undefined && { preset }) };
}

function svg<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>, ...children: (SVGElement | string)[]): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  for (const c of children) el.append(c);
  return el;
}

/** The floor as SVG. GM view shows secrets (red), ducts (dashed), deadzones (hatched), locks. */
export interface MapMarker {
  readonly id: string;
  readonly at: readonly [number, number];
  readonly label: string;
  readonly ran: boolean;
}

function markersFor(floor: Floor, events: readonly EventCard[]): MapMarker[] {
  return events.flatMap((e) => {
    const at = markerAt(floor, e);
    return at ? [{ id: e.id, at, label: `${e.title} (${e.where.label})`, ran: e.ran === true }] : [];
  });
}

/** A group pattern in a clearance's colour, as an SVG <pattern> (M3.6; same shapes as the VTT's files). */
function patternDef(pattern: PatternId, clearance: Clearance, size = CELL * 2.5): SVGPatternElement {
  const p = svg("pattern", { id: `pat-${pattern}-${clearance}`, width: size, height: size, patternUnits: "userSpaceOnUse" });
  const g = svg("g", { transform: `scale(${String(size / PATTERN_TILE)})`, opacity: 0.6 });
  g.innerHTML = patternBody(pattern).replaceAll("#fff", CLEARANCE_COLOURS[clearance].main);
  p.append(g);
  return p;
}

export function floorSvg(f: Floor, onRoom?: (r: Room) => void, selected = "", markers: readonly MapMarker[] = [], onMarker?: (id: string) => void): SVGSVGElement {
  const root = svg("svg", { viewBox: `0 0 ${String(f.width * CELL)} ${String(f.height * CELL)}`, class: "floor", role: "img", "aria-label": "Floor map" });
  const defs = svg(
    "defs",
    {},
    svg("pattern", { id: "dz", width: 6, height: 6, patternUnits: "userSpaceOnUse", patternTransform: "rotate(45)" }, svg("line", { x1: 0, y1: 0, x2: 0, y2: 6, class: "dz" })),
  );
  const made = new Set<string>();
  for (const r of f.rooms) {
    const p = roomStyle(r).pattern;
    if (p === undefined || made.has(`${p}-${r.clearance}`)) continue;
    made.add(`${p}-${r.clearance}`);
    defs.append(patternDef(p, r.clearance));
  }
  root.append(defs);
  // Hallway and passage cells, merged into runs per row.
  f.rows.forEach((row, y) => {
    const re = /[^ ]+/g;
    for (let m = re.exec(row); m; m = re.exec(row)) {
      let start = m.index;
      for (let i = m.index; i <= m.index + m[0].length; i++) {
        if (i === m.index + m[0].length || row[i] !== row[start]) {
          root.append(svg("rect", { x: start * CELL, y: y * CELL, width: (i - start) * CELL, height: CELL, class: row[start] === "." ? "hall" : "passage" }));
          start = i;
        }
      }
    }
  });
  for (const r of f.rooms) {
    const g = svg("g", { class: `room${r.secret ? " secret" : ""}${r.locked === true ? " locked" : ""}${r.id === selected ? " selected" : ""}`, "data-room": r.id });
    // Clearance colours and the group's pattern (M3.6); secret rooms keep the GM's red.
    const style = roomStyle(r);
    const box = { x: r.x * CELL, y: r.y * CELL, width: r.w * CELL, height: r.h * CELL };
    g.append(svg("rect", { ...box, stroke: style.stroke, "stroke-width": 1, ...(!r.secret && { style: `fill: ${style.fill}` }) }));
    if (style.pattern !== undefined && !r.secret) g.append(svg("rect", { ...box, class: "pattern", style: `fill: url(#pat-${style.pattern}-${r.clearance})` }));
    if (r.deadzone) g.append(svg("rect", { ...box, class: "deadzone", style: "fill: url(#dz)" }));
    g.append(svg("text", { x: (r.x + 0.5) * CELL, y: (r.y + 1.8) * CELL }, `${r.locked === true ? "🔒 " : ""}${r.name}${r.links ? ` ⇄ ${r.links.map((l) => l.to).join(", ")}` : ""}`));
    if (onRoom) g.addEventListener("click", () => onRoom(r));
    root.append(g);
  }
  for (const w of floorWalls(f)) {
    const [x1, y1, x2, y2] = w.c;
    root.append(svg("line", { x1: x1 * CELL, y1: y1 * CELL, x2: x2 * CELL, y2: y2 * CELL, class: w.door ? `door ${w.door}` : "wall" }));
  }
  for (const d of f.ducts) {
    root.append(svg("polyline", { points: d.points.map(([x, y]) => `${String((x + 0.5) * CELL)},${String((y + 0.5) * CELL)}`).join(" "), class: "duct" }));
  }
  for (const m of markers) {
    const g = svg("g", { class: `event-marker${m.ran ? " ran" : ""}`, "data-event": m.id }, svg("title", {}, m.label));
    g.append(svg("circle", { cx: (m.at[0] + 0.5) * CELL, cy: (m.at[1] + 0.5) * CELL, r: CELL * 0.9 }));
    g.append(svg("text", { x: (m.at[0] + 0.5) * CELL, y: (m.at[1] + 0.85) * CELL, "text-anchor": "middle" }, m.ran ? "✓" : "!"));
    if (onMarker) g.addEventListener("click", (e) => {
      e.stopPropagation();
      onMarker(m.id);
    });
    root.append(g);
  }
  return root;
}

export function sectorPanel(state: GameState, submit: (a: Action) => void, rerender: () => void = () => undefined): HTMLElement {
  const sector = state.sector;
  const preset = h("select", { "aria-label": "Sector preset" }, ...options(SECTOR_PRESETS.map((p) => [p.id, p.name] as const), ui.presetId));
  preset.addEventListener("change", () => (ui.presetId = preset.value));
  const mode = h("select", { "aria-label": "Map size" }, ...options([["floors", "Floors (rogue-lite)"], ["full", "Full scale (open world)"]], ui.fullScale ? "full" : "floors"));
  const population = h("input", { type: "number", min: MIN_POPULATION, max: MAX_POPULATION, step: 500, value: ui.population, class: "num", "aria-label": "Citizens" });
  const populationLabel = h("label", { class: "inline", hidden: !ui.fullScale }, population, " citizens");
  mode.addEventListener("change", () => {
    ui.fullScale = mode.value === "full";
    populationLabel.hidden = !ui.fullScale;
  });
  population.addEventListener("change", () => (ui.population = Number(population.value)));
  const generate = h(
    "button",
    {
      type: "button",
      class: sector ? "" : "primary",
      onclick: () => {
        if (sector && !confirm(`Replace sector ${sector.code}? Its floors are discarded.`)) return;
        submit({ type: "generateSector", by: GM, tables: mapTables(ui.presetId), ...(ui.fullScale && { population: ui.population }) });
      },
    },
    sector ? "New sector" : "Generate a sector",
  );
  const head = h("div", {}, h("div", { class: "actions" }, preset, mode, populationLabel, generate), handSectorControls(state, submit, () => mapTables(ui.presetId)));
  if (!sector) return h("div", {}, head, h("p", { class: "meta" }, "No sector yet. One click makes a self-sufficient sector and the first subsector's floor; or start a blank one and build it room by room."));

  const sub = sector.subsectors.find((s) => s.id === sector.current);
  if (sector.fullScale) return fullScalePanel(sector, head, submit, state.events.stocked);
  const subs = h(
    "ul",
    { class: "subsectors" },
    ...sector.subsectors.map((s) =>
      h(
        "li",
        { class: s.id === sector.current ? "current" : "" },
        h("strong", {}, s.name),
        ` — ${String(s.roomTypeIds.length)} rooms; links ${s.links.map((l) => `${l.kind} → ${l.to}`).join(", ")}${s.floor ? "" : " (not generated)"} `,
        s.id === sector.current ? "" : h("button", { type: "button", onclick: () => submit({ type: "goToSubsector", by: GM, subsectorId: s.id }) }, "Team goes here"),
      ),
    ),
  );
  const floor = sub?.floor;
  if (sub && gridOpen(sector, sub)) return h("div", {}, head, h("p", {}, h("strong", {}, `Sector ${sector.code}, ${sub.name}: grid editor`)), gridEditor(sector, sub, submit, rerender));
  if (!sub || !floor) {
    return h(
      "div",
      {},
      head,
      h("p", {}, `Sector ${sector.code}`),
      subs,
      sub ? roomListEditor(sector, sub, submit) : "",
      sub ? h("div", { class: "actions" }, h("button", { type: "button", onclick: () => openGrid(sector, sub, rerender) }, "Draw this floor in the grid editor")) : "",
    );
  }

  const secrets = secretIds(floor);
  const describeSecret = (id: string) => {
    const room = floor.rooms.find((r) => r.id === id);
    if (room) return `Secret room: ${room.name}`;
    const hall = floor.hallways.find((x) => x.id === id);
    if (hall) return `Secret passage from ${floor.rooms.find((r) => r.id === hall.from)?.name ?? hall.from}`;
    if (floor.doors.some((d) => d.id === id)) return `Secret door ${id}`;
    const duct = floor.ducts.find((d) => d.id === id);
    const name = (rid: string) => floor.rooms.find((r) => r.id === rid)?.name ?? rid;
    return duct ? `Duct ${name(duct.from)} ↔ ${name(duct.to)}` : id;
  };
  const reveal = h(
    "details",
    {},
    h("summary", {}, `Secrets (${String(secrets.size)}; ${String(floor.revealed.length)} shown to players)`),
    h(
      "ul",
      { class: "secrets" },
      ...[...secrets].map((id) => {
        const box = h("input", { type: "checkbox", checked: floor.revealed.includes(id) });
        box.addEventListener("change", () => submit({ type: "revealMapFeature", by: GM, subsectorId: sub.id, featureId: id, revealed: box.checked }));
        return h("li", {}, h("label", { class: "inline" }, box, ` ${describeSecret(id)}`));
      }),
    ),
  );
  const view = h("input", { type: "checkbox", checked: ui.playersView });
  view.addEventListener("change", () => {
    ui.playersView = view.checked;
    host.replaceChildren(drawing());
  });
  const drawing = () =>
    ui.playersView
      ? floorSvg(publicFloor(floor))
      : floorSvg(
          floor,
          (r) => {
            ui.selected = r.id === ui.selected ? "" : r.id;
            host.replaceChildren(drawing());
            editorHost.replaceChildren(selectedEditor());
          },
          ui.selected,
          markersFor(floor, state.events.stocked[sub.id] ?? []),
          openEvent,
        );
  const host = h("div", { class: "floor-host" }, drawing());
  const selectedEditor = () => {
    const r = floor.rooms.find((x) => x.id === ui.selected);
    return r ? roomEditor(state, sub, r, submit) : h("span", { class: "meta" }, "Click a room to select it: rename, retype, lock it.");
  };
  const editorHost = h("div", {}, selectedEditor());
  return h(
    "div",
    {},
    head,
    h("p", {}, h("strong", {}, `Sector ${sector.code}, ${sub.name}`), ` — ${String(Math.round(floor.width * SQUARE_METRES))} × ${String(Math.round(floor.height * SQUARE_METRES))} m, ${String(floor.rooms.length)} rooms`),
    subs,
    h(
      "div",
      { class: "actions" },
      h("button", { type: "button", onclick: () => submit({ type: "rerollFloor", by: GM, subsectorId: sub.id }) }, "Re-roll this floor (keeps 🔒 rooms)"),
      h("button", { type: "button", onclick: () => openGrid(sector, sub, rerender) }, "Edit in the grid editor"),
      h("label", { class: "inline" }, view, " Show what players see"),
    ),
    editorHost,
    host,
    mapLegend(),
    roomListEditor(sector, sub, submit),
    reveal,
  );
}

/** Full scale: the whole sector grid; generated chunks drawn in place, the rest as outlines. Click a chunk to move the team. */
function fullScalePanel(sector: Sector, head: HTMLElement, submit: (a: Action) => void, stocked: GameState["events"]["stocked"]): HTMLElement {
  const fs = sector.fullScale;
  if (!fs) return head;
  const S = fs.chunkSize * CELL;
  const root = svg("svg", { viewBox: `0 0 ${String(fs.cols * S)} ${String(fs.rows * S)}`, class: "floor sector", role: "img", "aria-label": "Sector map" });
  for (const c of sector.subsectors) {
    const x = (c.col ?? 0) * S;
    const y = (c.row ?? 0) * S;
    const g = svg("g", { class: `chunk${c.id === sector.current ? " current" : ""}${c.floor ? "" : " pending"}`, "data-chunk": c.id });
    if (c.floor) {
      const floor = c.floor;
      const inner =
        ui.playersView || c.id !== sector.current ? floorSvg(ui.playersView ? publicFloor(floor) : floor) : floorSvg(floor, undefined, "", markersFor(floor, stocked[c.id] ?? []), openEvent);
      inner.setAttribute("x", String(x));
      inner.setAttribute("y", String(y));
      inner.setAttribute("width", String(S));
      inner.setAttribute("height", String(S));
      g.append(inner);
    }
    g.append(svg("rect", { x, y, width: S, height: S, class: "chunk-frame" }));
    g.append(svg("text", { x: x + 8, y: y + 20, class: "chunk-label" }, `${c.name} · ${String(c.roomTypeIds.length)} rooms${c.floor ? "" : " (not generated)"}`));
    g.addEventListener("click", () => {
      if (c.id !== sector.current) submit({ type: "goToSubsector", by: GM, subsectorId: c.id });
    });
    root.append(g);
  }
  const current = sector.subsectors.find((c) => c.id === sector.current);
  const generated = sector.subsectors.filter((c) => c.floor).length;
  const view = h("input", { type: "checkbox", checked: ui.playersView });
  view.addEventListener("change", () => {
    ui.playersView = view.checked;
    host.replaceChildren(fullScalePanel(sector, head, submit, stocked));
  });
  const host = h(
    "div",
    {},
    head,
    h(
      "p",
      {},
      h("strong", {}, `Sector ${sector.code}, full scale`),
      ` — ${fs.population.toLocaleString()} citizens, ${String(fs.cols)} × ${String(fs.rows)} blocks of ${String(Math.round(fs.chunkSize * SQUARE_METRES))} m; ${String(generated)} generated. The team is in ${current?.name ?? "?"}.`,
    ),
    h(
      "div",
      { class: "actions" },
      current ? h("button", { type: "button", onclick: () => submit({ type: "rerollFloor", by: GM, subsectorId: current.id }) }, `Re-roll ${current.name}`) : "",
      h("label", { class: "inline" }, view, " Show what players see"),
      h("span", { class: "meta" }, "Click a block to move the team there; it and its neighbours are generated."),
    ),
    root,
  );
  return host;
}

/** The map key (M3.6): clearance colours, and the pattern of each service group. */
export function mapLegend(): HTMLElement {
  const swatch = (fill: string, stroke: string, pattern?: PatternId) => {
    const s = svg("svg", { width: 28, height: 18, viewBox: "0 0 28 18", class: "swatch" });
    if (pattern !== undefined) s.append(svg("defs", {}, patternDef(pattern, "blue", 12)));
    s.append(svg("rect", { x: 1, y: 1, width: 26, height: 16, stroke, "stroke-width": 2, style: `fill: ${fill}` }));
    if (pattern !== undefined) s.append(svg("rect", { x: 1, y: 1, width: 26, height: 16, style: `fill: url(#pat-${pattern}-blue)` }));
    return s;
  };
  const item = (s: SVGElement, label: string) => h("li", {}, s, ` ${label}`);
  return h(
    "details",
    { class: "map-legend" },
    h("summary", {}, "Map key"),
    h("ul", { class: "legend" }, ...CLEARANCES.map((c) => item(swatch(CLEARANCE_COLOURS[c].dark, CLEARANCE_COLOURS[c].main), c[0]?.toUpperCase() + c.slice(1)))),
    h("ul", { class: "legend" }, ...Object.entries(GROUP_PATTERNS).map(([g, p]) => item(swatch(CLEARANCE_COLOURS.blue.dark, CLEARANCE_COLOURS.blue.main, p), GROUP_LABELS[g] ?? g))),
    h("p", { class: "meta" }, "Room colour: the clearance needed to enter. Pattern: the service group that runs it. Plain rooms: nobody in particular."),
  );
}

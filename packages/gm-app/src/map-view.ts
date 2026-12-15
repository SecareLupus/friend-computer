import { ROOM_TYPES, SECTOR_PRESETS } from "@friend-computer/content";
import { floorWalls, publicFloor, secretIds, SQUARE_METRES, type Action, type Floor, type GameState, type MapTables, type Room } from "@friend-computer/core";
import { h, options } from "./dom.js";

/** The console's Sector panel (D22): generate, move, re-roll with locks, reveal secrets. */

const GM = { kind: "gm" } as const;
const SVG = "http://www.w3.org/2000/svg";
const CELL = 6;

/** UI state that survives re-renders. */
const ui = { presetId: SECTOR_PRESETS[0]?.id ?? "", selected: "", playersView: false };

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
export function floorSvg(f: Floor, onRoom?: (r: Room) => void, selected = ""): SVGSVGElement {
  const root = svg("svg", { viewBox: `0 0 ${String(f.width * CELL)} ${String(f.height * CELL)}`, class: "floor", role: "img", "aria-label": "Floor map" });
  root.append(
    svg(
      "defs",
      {},
      svg("pattern", { id: "dz", width: 6, height: 6, patternUnits: "userSpaceOnUse", patternTransform: "rotate(45)" }, svg("line", { x1: 0, y1: 0, x2: 0, y2: 6, class: "dz" })),
    ),
  );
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
    g.append(svg("rect", { x: r.x * CELL, y: r.y * CELL, width: r.w * CELL, height: r.h * CELL }));
    if (r.deadzone) g.append(svg("rect", { x: r.x * CELL, y: r.y * CELL, width: r.w * CELL, height: r.h * CELL, fill: "url(#dz)", class: "deadzone" }));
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
  return root;
}

export function sectorPanel(state: GameState, submit: (a: Action) => void): HTMLElement {
  const sector = state.sector;
  const preset = h("select", { "aria-label": "Sector preset" }, ...options(SECTOR_PRESETS.map((p) => [p.id, p.name] as const), ui.presetId));
  preset.addEventListener("change", () => (ui.presetId = preset.value));
  const generate = h(
    "button",
    {
      type: "button",
      class: sector ? "" : "primary",
      onclick: () => {
        if (!sector || confirm(`Replace sector ${sector.code}? Its floors are discarded.`)) submit({ type: "generateSector", by: GM, tables: mapTables(ui.presetId) });
      },
    },
    sector ? "New sector" : "Generate a sector",
  );
  const head = h("div", { class: "actions" }, preset, generate);
  if (!sector) return h("div", {}, head, h("p", { class: "meta" }, "No sector yet. One click makes a self-sufficient sector and the first subsector's floor."));

  const sub = sector.subsectors.find((s) => s.id === sector.current);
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
  if (!sub || !floor) return h("div", {}, head, h("p", {}, `Sector ${sector.code}`), subs);

  const selected = floor.rooms.find((r) => r.id === ui.selected);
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
            submit({ type: "setRoomLocked", by: GM, subsectorId: sub.id, roomId: r.id, locked: r.locked !== true });
          },
          ui.selected,
        );
  const host = h("div", { class: "floor-host" }, drawing());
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
      h("label", { class: "inline" }, view, " Show what players see"),
      h("span", { class: "meta" }, selected ? `Selected: ${selected.name}` : "Click a room to lock or unlock it."),
    ),
    host,
    reveal,
  );
}

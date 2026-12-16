import {
  blankFloor,
  checkFloor,
  CLEARANCES,
  doorEdges,
  FLOOR_MAX,
  FLOOR_MIN,
  HALLWAY_WIDTHS,
  type Action,
  type Clearance,
  type Door,
  type DoorKind,
  type Floor,
  type HallwayKind,
  type Room,
  type Sector,
  type Subsector,
} from "@friend-computer/core";
import { h, options } from "./dom.js";
import { floorSvg } from "./map-view.js";

/**
 * The grid editor (M3 Phase E, D24): exact shapes and layout for any floor, generated or
 * hand-made. Edits happen on a local draft; Save sends the whole floor (`setFloor`). The
 * floor is checked as you go and problems are warnings, never blocks. Foundry rebuilds the
 * Scene from the saved floor as usual.
 */

const GM = { kind: "gm" } as const;
const CELL = 6; // floorSvg's cell size in SVG units

// --- pure edits ----------------------------------------------------------------------------------------

export function uniqueId(f: Floor, prefix: string): string {
  const used = new Set([...f.rooms.map((r) => r.id), ...f.doors.map((d) => d.id), ...f.hallways.map((x) => x.id), ...f.ducts.map((d) => d.id)]);
  let n = 1;
  while (used.has(`${prefix}${String(n)}`)) n++;
  return `${prefix}${String(n)}`;
}

/** Paint one cell: "." hallway, " " rock, or a passage letter. */
export function paint(f: Floor, x: number, y: number, ch: string): Floor {
  const row = f.rows[y];
  if (row === undefined || x < 0 || x >= f.width || row[x] === ch) return f;
  return { ...f, rows: f.rows.map((r, i) => (i === y ? r.slice(0, x) + ch + r.slice(x + 1) : r)) };
}

export interface Edge {
  readonly dir: "v" | "h";
  readonly x: number;
  readonly y: number;
}

/** The cell edge nearest a point in cell units. */
export function nearestEdge(fx: number, fy: number): Edge {
  const dx = Math.abs(fx - Math.round(fx));
  const dy = Math.abs(fy - Math.round(fy));
  return dx <= dy ? { dir: "v", x: Math.round(fx), y: Math.floor(fy) } : { dir: "h", x: Math.floor(fx), y: Math.round(fy) };
}

const edgeKey = (e: Edge) => `${e.dir}:${String(e.x)}:${String(e.y)}`;

export function doorAt(f: Floor, e: Edge): Door | undefined {
  return f.doors.find((d) => doorEdges(d).includes(edgeKey(e)));
}

/** Place a door on an edge; on an existing door of the same kind, remove it; another kind, change it. */
export function toggleDoor(f: Floor, e: Edge, kind: DoorKind): Floor {
  const existing = doorAt(f, e);
  if (existing) {
    if (existing.kind === kind) return { ...f, doors: f.doors.filter((d) => d !== existing) };
    return { ...f, doors: f.doors.map((d) => (d === existing ? { ...d, kind } : d)) };
  }
  return { ...f, doors: [...f.doors, { id: uniqueId(f, "gd"), dir: e.dir, x: e.x, y: e.y, length: 1, kind }] };
}

export function roomAt(f: Floor, x: number, y: number): Room | undefined {
  // The last drawn room wins, as on screen.
  return [...f.rooms].reverse().find((r) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h);
}

export function addRoom(f: Floor, rect: { x: number; y: number; w: number; h: number }, typeId: string, name: string, clearance: Clearance): Floor {
  const room: Room = { id: uniqueId(f, "g"), typeId, name, ...rect, secret: false, deadzone: false, clearance };
  return { ...f, rooms: [...f.rooms, room] };
}

export function updateRoom(f: Floor, id: string, patch: Partial<Room>): Floor {
  return { ...f, rooms: f.rooms.map((r) => (r.id === id ? { ...r, ...patch } : r)) };
}

/** Move a room, keeping it on the floor; its vent moves with it. */
export function moveRoom(f: Floor, id: string, x: number, y: number): Floor {
  const r = f.rooms.find((q) => q.id === id);
  if (!r) return f;
  const nx = Math.max(0, Math.min(f.width - r.w, x));
  const ny = Math.max(0, Math.min(f.height - r.h, y));
  const vent = r.vent ? ([r.vent[0] + nx - r.x, r.vent[1] + ny - r.y] as const) : undefined;
  return updateRoom(f, id, { x: nx, y: ny, ...(vent && { vent }) });
}

/** Remove a room with its ducts (and hallway records naming it). */
export function removeRoom(f: Floor, id: string): Floor {
  return {
    ...f,
    rooms: f.rooms.filter((r) => r.id !== id),
    ducts: f.ducts.filter((d) => d.from !== id && d.to !== id),
    hallways: f.hallways.filter((x) => x.from !== id && x.to !== id),
  };
}

/** Grow or crop the floor; rows are padded with rock. */
export function resizeFloor(f: Floor, width: number, height: number): Floor {
  const w = Math.max(FLOOR_MIN, Math.min(FLOOR_MAX, Math.round(width)));
  const hgt = Math.max(FLOOR_MIN, Math.min(FLOOR_MAX, Math.round(height)));
  const rows = Array.from({ length: hgt }, (_, y) => (f.rows[y] ?? "").slice(0, w).padEnd(w, " "));
  return { ...f, width: w, height: hgt, rows };
}

/** A duct between two rooms' vents (each room gets a vent at its centre if it has none). */
export function addDuct(f: Floor, a: string, b: string): Floor {
  let next = f;
  const vent = (id: string): readonly [number, number] | undefined => {
    const r = next.rooms.find((q) => q.id === id);
    if (!r) return undefined;
    if (r.vent) return r.vent;
    const v = [r.x + Math.floor(r.w / 2), r.y + Math.floor(r.h / 2)] as const;
    next = updateRoom(next, id, { vent: v });
    return v;
  };
  const va = vent(a);
  const vb = vent(b);
  if (!va || !vb || a === b) return f;
  const points = va[0] === vb[0] || va[1] === vb[1] ? [va, vb] : [va, [vb[0], va[1]] as const, vb];
  return { ...next, ducts: [...next.ducts, { id: uniqueId(next, "gv"), from: a, to: b, points }] };
}

// --- the view ------------------------------------------------------------------------------------------

type Tool = "select" | "room" | "hall" | "passage" | "erase" | "door" | "vent" | "duct";
const TOOLS: [Tool, string][] = [
  ["select", "Select / move"],
  ["room", "Draw a room"],
  ["hall", "Paint hallway"],
  ["passage", "Paint secret passage"],
  ["erase", "Erase to rock"],
  ["door", "Doors"],
  ["vent", "Set a vent"],
  ["duct", "Duct between rooms"],
];

const grid: {
  key: string;
  floor: Floor | undefined;
  tool: Tool;
  selRoom: string;
  selDoor: string;
  roomType: string;
  doorKind: DoorKind;
  mark: string;
  ductFrom: string;
  dirty: boolean;
} = { key: "", floor: undefined, tool: "select", selRoom: "", selDoor: "", roomType: "", doorKind: "door", mark: "a", ductFrom: "", dirty: false };

const keyOf = (sector: Sector, sub: Subsector) => `${sector.code}:${sub.id}`;

export function gridOpen(sector: Sector, sub: Subsector): boolean {
  return grid.key === keyOf(sector, sub) && grid.floor !== undefined;
}

/** Open the editor on a subsector's floor (a blank one if it has none). */
export function openGrid(sector: Sector, sub: Subsector, rerender: () => void): void {
  const size = sector.fullScale?.chunkSize ?? 60;
  Object.assign(grid, { key: keyOf(sector, sub), floor: sub.floor ?? blankFloor(size, sector.fullScale ? size : 40), selRoom: "", selDoor: "", ductFrom: "", dirty: !sub.floor });
  rerender();
}

function closeGrid(): void {
  Object.assign(grid, { key: "", floor: undefined, dirty: false });
}

export function gridEditor(sector: Sector, sub: Subsector, submit: (a: Action) => void, rerender: () => void): HTMLElement {
  const host = h("div", { class: "grid-editor" });
  const types = Object.values(sector.roomTypes).sort((a, b) => a.name.localeCompare(b.name));
  if (grid.roomType === "" || !sector.roomTypes[grid.roomType]) grid.roomType = types[0]?.id ?? "";
  const set = (f: Floor) => {
    grid.floor = f;
    grid.dirty = true;
    draw();
  };
  const cellOf = (svgEl: SVGSVGElement, e: PointerEvent): [number, number] => {
    const p = svgEl.createSVGPoint();
    p.x = e.clientX;
    p.y = e.clientY;
    const m = svgEl.getScreenCTM();
    const q = m ? p.matrixTransform(m.inverse()) : p;
    return [q.x / CELL, q.y / CELL];
  };

  const draw = () => {
    const f = grid.floor;
    if (!f) return;
    const svgEl = floorSvg(f, undefined, grid.selRoom);
    svgEl.classList.add("editing");
    svgEl.style.touchAction = "none";
    svgEl.addEventListener("pointerdown", (e) => onDown(svgEl, e));
    host.replaceChildren(toolbar(), svgEl, sidePanel(), warnings());
  };

  // Drags and painting follow the pointer on the window, so redraws don't lose it.
  const onDown = (svgEl: SVGSVGElement, e: PointerEvent) => {
    const f = grid.floor;
    if (!f) return;
    e.preventDefault();
    const [fx, fy] = cellOf(svgEl, e);
    const cx = Math.floor(fx);
    const cy = Math.floor(fy);
    const current = () => host.querySelector<SVGSVGElement>("svg.floor") ?? svgEl;
    const follow = (move: (x: number, y: number, fx: number, fy: number) => void, end?: () => void) => {
      const mv = (ev: PointerEvent) => {
        const [mx, my] = cellOf(current(), ev);
        move(Math.floor(mx), Math.floor(my), mx, my);
      };
      const up = () => {
        window.removeEventListener("pointermove", mv);
        window.removeEventListener("pointerup", up);
        end?.();
      };
      window.addEventListener("pointermove", mv);
      window.addEventListener("pointerup", up);
    };
    switch (grid.tool) {
      case "select": {
        const r = roomAt(f, cx, cy);
        const d = doorAt(f, nearestEdge(fx, fy));
        if (d && (!r || Math.min(Math.abs(fx - Math.round(fx)), Math.abs(fy - Math.round(fy))) < 0.25)) {
          Object.assign(grid, { selDoor: d.id, selRoom: "" });
          draw();
          return;
        }
        Object.assign(grid, { selRoom: r?.id ?? "", selDoor: "" });
        draw();
        if (r) {
          const ox = cx - r.x;
          const oy = cy - r.y;
          follow((x, y) => {
            const cur = grid.floor?.rooms.find((q) => q.id === r.id);
            if (cur && (cur.x !== x - ox || cur.y !== y - oy) && grid.floor) set(moveRoom(grid.floor, r.id, x - ox, y - oy));
          });
        }
        return;
      }
      case "room": {
        const start: [number, number] = [cx, cy];
        let rect = { x: cx, y: cy, w: 1, h: 1 };
        const preview = () => {
          const s = current();
          s.querySelector(".draft-rect")?.remove();
          const el = document.createElementNS("http://www.w3.org/2000/svg", "rect");
          for (const [k, v] of Object.entries({ x: rect.x * CELL, y: rect.y * CELL, width: rect.w * CELL, height: rect.h * CELL, class: "draft-rect" })) el.setAttribute(k, String(v));
          s.append(el);
        };
        preview();
        follow(
          (x, y) => {
            const x0 = Math.max(0, Math.min(start[0], x));
            const y0 = Math.max(0, Math.min(start[1], y));
            rect = { x: x0, y: y0, w: Math.min(f.width, Math.max(start[0], x) + 1) - x0, h: Math.min(f.height, Math.max(start[1], y) + 1) - y0 };
            preview();
          },
          () => {
            const t = sector.roomTypes[grid.roomType];
            if (!grid.floor || !t || rect.w < 2 || rect.h < 2) return draw();
            set(addRoom(grid.floor, rect, t.id, t.name, t.clearance));
            grid.selRoom = grid.floor.rooms[grid.floor.rooms.length - 1]?.id ?? "";
            draw();
          },
        );
        return;
      }
      case "hall":
      case "passage":
      case "erase": {
        const ch = grid.tool === "hall" ? "." : grid.tool === "erase" ? " " : grid.mark;
        set(paint(f, cx, cy, ch));
        follow((x, y) => grid.floor && set(paint(grid.floor, x, y, ch)));
        return;
      }
      case "door":
        set(toggleDoor(f, nearestEdge(fx, fy), grid.doorKind));
        return;
      case "vent": {
        const r = roomAt(f, cx, cy);
        if (r) set(updateRoom(f, r.id, { vent: [cx, cy] }));
        return;
      }
      case "duct": {
        const r = roomAt(f, cx, cy);
        if (!r) return;
        if (grid.ductFrom === "" || grid.ductFrom === r.id) {
          grid.ductFrom = r.id;
          draw();
          return;
        }
        const from = grid.ductFrom;
        grid.ductFrom = "";
        set(addDuct(f, from, r.id));
        return;
      }
    }
  };

  const toolbar = () => {
    const f = grid.floor as Floor;
    const tool = h("select", { "aria-label": "Grid tool" }, ...options(TOOLS, grid.tool));
    tool.addEventListener("change", () => {
      grid.tool = tool.value as Tool;
      grid.ductFrom = "";
      draw();
    });
    const roomType = h("select", { "aria-label": "New room type" }, ...options(types.map((t): [string, string] => [t.id, t.name]), grid.roomType));
    roomType.addEventListener("change", () => (grid.roomType = roomType.value));
    const doorKind = h("select", { "aria-label": "Door kind" }, ...options(["open", "door", "locked", "secret"].map((k): [string, string] => [k, k]), grid.doorKind));
    doorKind.addEventListener("change", () => (grid.doorKind = doorKind.value as DoorKind));
    const mark = h("select", { "aria-label": "Passage letter" }, ...options("abcdefghijklmnopqrstuvwxyz".split("").map((c): [string, string] => [c, `passage ${c}`]), grid.mark));
    mark.addEventListener("change", () => (grid.mark = mark.value));
    const width = h("input", { type: "number", min: FLOOR_MIN, max: FLOOR_MAX, value: f.width, class: "num", "aria-label": "Floor width", disabled: sector.fullScale !== undefined });
    const height = h("input", { type: "number", min: FLOOR_MIN, max: FLOOR_MAX, value: f.height, class: "num", "aria-label": "Floor height", disabled: sector.fullScale !== undefined });
    const resize = () => grid.floor && set(resizeFloor(grid.floor, Number(width.value), Number(height.value)));
    width.addEventListener("change", resize);
    height.addEventListener("change", resize);
    const hint: Record<Tool, string> = {
      select: "Click a room or door to select it; drag a room to move it.",
      room: "Drag out a rectangle (at least 2 × 2).",
      hall: "Click or drag to paint hallway squares.",
      passage: "Paint a secret passage; add a matching secret hallway below so you can reveal it.",
      erase: "Click or drag to turn squares back to rock.",
      door: "Click a wall: places a door of the chosen kind; again removes it; another kind changes it.",
      vent: "Click inside a room to put its vent there.",
      duct: grid.ductFrom !== "" ? "Now click the room at the other end." : "Click a room, then another: a crawl-only duct between their vents.",
    };
    return h(
      "div",
      {},
      h(
        "div",
        { class: "actions" },
        tool,
        grid.tool === "room" ? roomType : "",
        grid.tool === "door" ? doorKind : "",
        grid.tool === "passage" ? mark : "",
        h("label", { class: "inline" }, "Size ", width, " × ", height),
        h(
          "button",
          {
            type: "button",
            class: grid.dirty ? "primary" : "",
            onclick: () => {
              if (!grid.floor) return;
              submit({ type: "setFloor", by: GM, subsectorId: sub.id, floor: grid.floor });
              closeGrid();
            },
          },
          "Save floor",
        ),
        h(
          "button",
          {
            type: "button",
            onclick: () => {
              if (grid.dirty && !confirm("Discard your changes to this floor?")) return;
              closeGrid();
              rerender();
            },
          },
          "Close without saving",
        ),
      ),
      h("p", { class: "meta" }, hint[grid.tool]),
    );
  };

  const sidePanel = () => {
    const f = grid.floor as Floor;
    const parts: (HTMLElement | string)[] = [];
    const room = f.rooms.find((r) => r.id === grid.selRoom);
    if (room) {
      const field = (label: string, el: HTMLInputElement | HTMLSelectElement, apply: (v: string) => Partial<Room>) => {
        el.addEventListener("change", () => grid.floor && set(updateRoom(grid.floor, room.id, apply(el.value))));
        return h("label", { class: "inline" }, `${label} `, el);
      };
      const num = (v: number, label: string) => h("input", { type: "number", value: v, min: 0, class: "num", "aria-label": `Room ${label}` });
      const check = (label: string, on: boolean, apply: (v: boolean) => Partial<Room>) => {
        const box = h("input", { type: "checkbox", checked: on, "aria-label": `Room ${label}` });
        box.addEventListener("change", () => grid.floor && set(updateRoom(grid.floor, room.id, apply(box.checked))));
        return h("label", { class: "inline" }, box, ` ${label}`);
      };
      parts.push(
        h(
          "div",
          { class: "actions" },
          h("strong", {}, "Room: "),
          field("Name", h("input", { type: "text", value: room.name, "aria-label": "Room name" }), (v) => (v.trim() === "" ? {} : { name: v.trim() })),
          field("Type", h("select", { "aria-label": "Room type" }, ...options(types.map((t): [string, string] => [t.id, t.name]), room.typeId)), (v) => ({ typeId: v })),
          field("Clearance", h("select", { "aria-label": "Room clearance" }, ...options(CLEARANCES.map((c): [string, string] => [c, c]), room.clearance)), (v) => ({ clearance: v as Clearance })),
        ),
        h(
          "div",
          { class: "actions" },
          field("x", num(room.x, "x"), (v) => ({ x: Math.max(0, Math.round(Number(v))) })),
          field("y", num(room.y, "y"), (v) => ({ y: Math.max(0, Math.round(Number(v))) })),
          field("w", num(room.w, "width"), (v) => ({ w: Math.max(1, Math.round(Number(v))) })),
          field("h", num(room.h, "height"), (v) => ({ h: Math.max(1, Math.round(Number(v))) })),
          check("secret", room.secret, (v) => ({ secret: v })),
          check("deadzone", room.deadzone, (v) => ({ deadzone: v })),
          check("locked", room.locked === true, (v) => ({ locked: v })),
          h(
            "button",
            {
              type: "button",
              onclick: () => {
                if (!grid.floor) return;
                grid.selRoom = "";
                set(removeRoom(grid.floor, room.id));
              },
            },
            "Delete room",
          ),
        ),
      );
    }
    const door = f.doors.find((d) => d.id === grid.selDoor);
    if (door) {
      const kind = h("select", { "aria-label": "Selected door kind" }, ...options(["open", "door", "locked", "secret"].map((k): [string, string] => [k, k]), door.kind));
      const clearance = h("select", { "aria-label": "Selected door clearance" }, ...options([["", "any"], ...CLEARANCES.map((c): [string, string] => [c, c])], door.clearance ?? ""));
      const length = h("input", { type: "number", min: 1, max: 40, value: door.length, class: "num", "aria-label": "Selected door length" });
      const patch = (f: (d: Door) => Door) => {
        if (!grid.floor) return;
        set({ ...grid.floor, doors: grid.floor.doors.map((d) => (d.id === door.id ? f(d) : d)) });
      };
      kind.addEventListener("change", () => patch((d) => ({ ...d, kind: kind.value as DoorKind })));
      clearance.addEventListener("change", () =>
        patch(({ clearance: _c, ...d }) => (void _c, clearance.value === "" ? d : { ...d, clearance: clearance.value as Clearance })),
      );
      length.addEventListener("change", () => patch((d) => ({ ...d, length: Math.max(1, Math.round(Number(length.value))) })));
      parts.push(
        h(
          "div",
          { class: "actions" },
          h("strong", {}, `Door ${door.id}: `),
          kind,
          h("label", { class: "inline" }, "clearance ", clearance),
          h("label", { class: "inline" }, "length ", length),
          h(
            "button",
            {
              type: "button",
              onclick: () => {
                if (!grid.floor) return;
                grid.selDoor = "";
                set({ ...grid.floor, doors: grid.floor.doors.filter((d) => d.id !== door.id) });
              },
            },
            "Delete door",
          ),
        ),
      );
    }
    // Hallway records: what events and reveals know the hallways by.
    const roomName = (id: string) => f.rooms.find((r) => r.id === id)?.name ?? id;
    const roomOpts = f.rooms.map((r): [string, string] => [r.id, r.name]);
    const from = h("select", { "aria-label": "New hallway from" }, ...options(roomOpts));
    const to = h("select", { "aria-label": "New hallway to" }, ...options(roomOpts));
    const kind = h("select", { "aria-label": "New hallway kind" }, ...options(Object.keys(HALLWAY_WIDTHS).map((k): [string, string] => [k, k]), "standard"));
    const secret = h("input", { type: "checkbox", "aria-label": "New hallway secret" });
    parts.push(
      h(
        "details",
        {},
        h("summary", {}, `Hallways (${String(f.hallways.length)}): kinds and secret passages`),
        h(
          "ul",
          { class: "room-list" },
          ...f.hallways.map((x) => {
            const k = h("select", { "aria-label": `Hallway ${x.id} kind` }, ...options(Object.keys(HALLWAY_WIDTHS).map((v): [string, string] => [v, v]), x.kind));
            k.addEventListener("change", () => grid.floor && set({ ...grid.floor, hallways: grid.floor.hallways.map((y) => (y.id === x.id ? { ...y, kind: k.value as HallwayKind } : y)) }));
            return h(
              "li",
              {},
              `${roomName(x.from)} – ${roomName(x.to)}${x.secret ? ` (secret, passage ${x.mark ?? "?"})` : ""} `,
              k,
              h("button", { type: "button", onclick: () => grid.floor && set({ ...grid.floor, hallways: grid.floor.hallways.filter((y) => y.id !== x.id) }) }, "✕"),
            );
          }),
        ),
        roomOpts.length >= 2
          ? h(
              "div",
              { class: "actions" },
              from,
              " – ",
              to,
              kind,
              h("label", { class: "inline" }, secret, ` secret (passage ${grid.mark})`),
              h(
                "button",
                {
                  type: "button",
                  onclick: () => {
                    if (!grid.floor || from.value === to.value) return;
                    const id = uniqueId(grid.floor, "gh");
                    set({ ...grid.floor, hallways: [...grid.floor.hallways, { id, kind: kind.value as HallwayKind, from: from.value, to: to.value, secret: secret.checked, ...(secret.checked && { mark: grid.mark }) }] });
                  },
                },
                "Add hallway",
              ),
            )
          : "",
      ),
      f.ducts.length > 0
        ? h(
            "details",
            {},
            h("summary", {}, `Ducts (${String(f.ducts.length)})`),
            h("ul", { class: "room-list" }, ...f.ducts.map((d) => h("li", {}, `${roomName(d.from)} ↔ ${roomName(d.to)} `, h("button", { type: "button", onclick: () => grid.floor && set({ ...grid.floor, ducts: grid.floor.ducts.filter((x) => x.id !== d.id) }) }, "✕")))),
          )
        : "",
    );
    return h("div", { class: "grid-side" }, ...parts);
  };

  const warnings = () => {
    const list = checkFloor(grid.floor as Floor);
    return list.length === 0
      ? h("p", { class: "meta grid-ok" }, "No problems found.")
      : h("div", { class: "grid-warnings" }, h("strong", {}, `${String(list.length)} warning${list.length === 1 ? "" : "s"} (saving is still allowed):`), h("ul", {}, ...list.slice(0, 12).map((w) => h("li", {}, w.text))));
  };

  draw();
  return host;
}

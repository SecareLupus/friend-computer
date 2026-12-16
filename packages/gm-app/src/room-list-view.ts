import { CLEARANCES, LINK_KINDS, type Action, type Clearance, type FloorLink, type GameState, type LinkKind, type Room, type Sector, type Subsector } from "@friend-computer/core";
import { h, options } from "./dom.js";

/**
 * Building sectors by hand (M3 Phase D, D24): the room-list editor (which rooms a subsector
 * has and how it links; the generator lays them out, locked rooms stay put) and the
 * selected room's details.
 */

const GM = { kind: "gm" } as const;

/** The editor's draft, kept across redraws until saved or the subsector changes. */
const draft: { key: string; rooms: string[]; links: FloorLink[]; name: string } = { key: "", rooms: [], links: [], name: "" };

const typeOptions = (sector: Sector, linkRooms: boolean): [string, string][] =>
  Object.values(sector.roomTypes)
    .filter((t) => (t.link !== undefined) === linkRooms)
    .map((t): [string, string] => [t.id, t.name])
    .sort((a, b) => a[1].localeCompare(b[1]));

export function roomListEditor(sector: Sector, sub: Subsector, submit: (a: Action) => void): HTMLElement {
  const key = `${sector.code}:${sub.id}:${sub.roomTypeIds.join(",")}:${sub.links.map((l) => `${l.to}/${l.kind}`).join(",")}:${sub.name}`;
  if (draft.key !== key) Object.assign(draft, { key, rooms: [...sub.roomTypeIds], links: [...sub.links], name: sub.name });
  const types = typeOptions(sector, false);
  const nameOf = (id: string) => sector.roomTypes[id]?.name ?? id;
  const redraw = () => host.replaceChildren(body());
  const body = (): HTMLElement => {
    const name = h("input", { type: "text", value: draft.name, "aria-label": "Subsector name" });
    name.addEventListener("change", () => (draft.name = name.value));
    const add = h("select", { "aria-label": "Add a room type" }, ...options([["", "Add a room…"], ...types]));
    add.addEventListener("change", () => {
      if (add.value !== "") draft.rooms.push(add.value);
      redraw();
    });
    const others = sector.subsectors.filter((s) => s.id !== sub.id);
    const linkTo = h("select", { "aria-label": "Link to" }, ...options([...others.map((s): [string, string] => [s.id, s.name]), ["outside", "Outside the sector"]]));
    const linkKind = h("select", { "aria-label": "Link kind" }, ...options(LINK_KINDS.map((k): [string, string] => [k, k])));
    const save = (layout: boolean) => submit({ type: "setSubsectorRooms", by: GM, subsectorId: sub.id, roomTypeIds: draft.rooms, name: draft.name, ...(!sector.fullScale && { links: draft.links }), layout });
    return h(
      "div",
      {},
      h("div", { class: "actions" }, h("label", { class: "inline" }, "Name ", name)),
      h(
        "ul",
        { class: "room-list" },
        ...draft.rooms.map((id, i) => {
          const sel = h("select", { "aria-label": `Room ${String(i + 1)} type` }, ...options(types, id));
          sel.addEventListener("change", () => (draft.rooms[i] = sel.value));
          return h(
            "li",
            {},
            sel,
            " ",
            h(
              "button",
              {
                type: "button",
                title: `Remove ${nameOf(id)}`,
                onclick: () => {
                  draft.rooms.splice(i, 1);
                  redraw();
                },
              },
              "✕",
            ),
          );
        }),
      ),
      h("div", { class: "actions" }, add, h("span", { class: "meta" }, `${String(draft.rooms.length)} rooms, plus a room for each kind of link.`)),
      sector.fullScale
        ? h("p", { class: "meta" }, "Full-scale blocks link through their edges.")
        : h(
            "div",
            {},
            h("strong", {}, "Links"),
            h(
              "ul",
              { class: "room-list" },
              ...draft.links.map((l, i) =>
                h(
                  "li",
                  {},
                  `${l.kind} → ${l.to === "outside" ? "outside" : (sector.subsectors.find((s) => s.id === l.to)?.name ?? l.to)} `,
                  h(
                    "button",
                    {
                      type: "button",
                      onclick: () => {
                        draft.links.splice(i, 1);
                        redraw();
                      },
                    },
                    "✕",
                  ),
                ),
              ),
            ),
            h(
              "div",
              { class: "actions" },
              linkKind,
              " to ",
              linkTo,
              h(
                "button",
                {
                  type: "button",
                  onclick: () => {
                    const l = { to: linkTo.value, kind: linkKind.value as LinkKind };
                    if (!draft.links.some((x) => x.to === l.to && x.kind === l.kind)) draft.links.push(l);
                    redraw();
                  },
                },
                "Add link",
              ),
            ),
          ),
      h(
        "div",
        { class: "actions" },
        h("button", { type: "button", onclick: () => save(false) }, "Save the list"),
        h("button", { type: "button", class: "primary", onclick: () => save(true) }, sub.floor ? "Save and lay out again (keeps 🔒 rooms)" : "Save and lay out"),
      ),
    );
  };
  const host = h("div", {}, body());
  return h("details", { class: "room-list-editor", open: !sub.floor }, h("summary", {}, `Rooms and links of ${sub.name} (room list)`), host);
}

/** The selected room's details (rename, type, clearance, secret). */
export function roomEditor(state: GameState, sub: Subsector, room: Room, submit: (a: Action) => void): HTMLElement {
  const sector = state.sector;
  if (!sector) return h("span");
  const edit = (patch: Omit<Extract<Action, { type: "editRoom" }>, "type" | "by" | "subsectorId" | "roomId">) => submit({ type: "editRoom", by: GM, subsectorId: sub.id, roomId: room.id, ...patch });
  const name = h("input", { type: "text", value: room.name, "aria-label": "Room name" });
  name.addEventListener("change", () => edit({ name: name.value }));
  const type = h("select", { "aria-label": "Room type" }, ...options(typeOptions(sector, room.links !== undefined && room.links.length > 0), room.typeId));
  type.addEventListener("change", () => edit({ typeId: type.value }));
  const clearance = h("select", { "aria-label": "Room clearance" }, ...options(CLEARANCES.map((c): [string, string] => [c, c]), room.clearance));
  clearance.addEventListener("change", () => edit({ clearance: clearance.value as Clearance }));
  const secret = h("input", { type: "checkbox", checked: room.secret, "aria-label": "Secret room" });
  secret.addEventListener("change", () => edit({ secret: secret.checked }));
  return h(
    "div",
    { class: "actions room-editor" },
    h("strong", {}, "Selected room: "),
    name,
    type,
    clearance,
    h("label", { class: "inline" }, secret, " secret"),
    h("button", { type: "button", onclick: () => submit({ type: "setRoomLocked", by: GM, subsectorId: sub.id, roomId: room.id, locked: room.locked !== true }) }, room.locked === true ? "🔒 Unlock" : "Lock"),
  );
}

/** Blank sector and the VTT switch, for the panel head. */
export function handSectorControls(state: GameState, submit: (a: Action) => void, tables: () => Parameters<typeof blankAction>[0]): HTMLElement {
  const count = h("input", { type: "number", min: 1, max: 12, value: 3, class: "num", "aria-label": "Blank sector subsectors" });
  const scenes = h("input", { type: "checkbox", checked: state.vtt.manageScenes, "aria-label": "Manage Foundry scenes" });
  scenes.addEventListener("change", () => submit({ type: "setVttOptions", by: GM, manageScenes: scenes.checked }));
  return h(
    "div",
    { class: "actions" },
    h(
      "button",
      {
        type: "button",
        onclick: () => {
          if (state.sector && !confirm(`Replace sector ${state.sector.code} with a blank one?`)) return;
          submit(blankAction(tables(), Number(count.value)));
        },
      },
      "Blank sector",
    ),
    h("label", { class: "inline" }, "with ", count, " subsectors"),
    h("label", { class: "inline", title: "Off: draw your own maps in Foundry; we leave its Scenes alone." }, scenes, " Manage Foundry scenes"),
  );
}

function blankAction(tables: Extract<Action, { type: "newSector" }>["tables"], subsectors: number): Action {
  return { type: "newSector", by: GM, tables, subsectors };
}

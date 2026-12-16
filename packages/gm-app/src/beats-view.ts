import { BEAT_KINDS, BEAT_LABELS, type Action, type Beat, type BeatKind, type GameState } from "@friend-computer/core";
import { Clock } from "./clock.js";
import { h, options } from "./dom.js";

/** The console's Beats panel (M3 Phase C, D24): the mission's outline, its timing, and Advance. */

const GM = { kind: "gm" } as const;
const ui = { addKind: "leg" as BeatKind };

/** Minutes the current beat has run, and its target. */
export function beatTiming(state: GameState, clock: Clock, now: number): { beat: Beat; index: number; elapsed: number; over: number } | undefined {
  const m = state.mission;
  const index = m?.currentBeat ?? 0;
  const beat = m?.beats?.[index];
  if (!beat) return undefined;
  const elapsed = Clock.minutes(clock.beatSince, now);
  return { beat, index, elapsed, over: elapsed - beat.minutes };
}

function roomTypeOptions(state: GameState): [string, string][] {
  const types = Object.values(state.sector?.roomTypes ?? {}).filter((t) => t.secret !== "always");
  return [["", "— no place —"], ...types.map((t): [string, string] => [t.id, t.name])];
}

function beatRow(state: GameState, beat: Beat, index: number, current: number, submit: (a: Action) => void): HTMLElement {
  const edit = (patch: Omit<Extract<Action, { type: "editBeat" }>, "type" | "by" | "beatId">) => submit({ type: "editBeat", by: GM, beatId: beat.id, ...patch });
  const title = h("input", { type: "text", value: beat.title, "aria-label": `Beat ${String(index + 1)} title` });
  title.addEventListener("change", () => edit({ title: title.value }));
  const minutes = h("input", { type: "number", min: 0, max: 600, value: beat.minutes, class: "num", "aria-label": `Beat ${String(index + 1)} minutes` });
  minutes.addEventListener("change", () => edit({ minutes: Number(minutes.value) }));
  const place = h("select", { "aria-label": `Beat ${String(index + 1)} place` }, ...options(roomTypeOptions(state), beat.place?.typeId ?? ""));
  place.addEventListener("change", () => edit({ placeTypeId: place.value === "" ? null : place.value }));
  const notes = h("textarea", { rows: 2, "aria-label": `Beat ${String(index + 1)} notes`, placeholder: "Your notes for this beat" }, beat.notes);
  notes.addEventListener("change", () => edit({ notes: notes.value }));
  const state_ = index < current ? "done" : index === current ? "current" : "upcoming";
  return h(
    "li",
    { class: `slot beat ${state_}${beat.locked ? " locked" : ""}`, "data-beat": beat.id },
    h(
      "div",
      { class: "slot-head" },
      h("strong", {}, `${index === current ? "▶ " : ""}${String(index + 1)}. ${BEAT_LABELS[beat.kind]}`),
      title,
      h("label", { class: "inline" }, minutes, " min"),
      place,
      h("button", { type: "button", onclick: () => edit({ locked: !beat.locked }) }, beat.locked ? "🔒 Locked" : "Lock"),
      h("button", { type: "button", title: "Earlier", onclick: () => submit({ type: "moveBeat", by: GM, beatId: beat.id, delta: -1 }) }, "↑"),
      h("button", { type: "button", title: "Later", onclick: () => submit({ type: "moveBeat", by: GM, beatId: beat.id, delta: 1 }) }, "↓"),
      h("button", { type: "button", onclick: () => submit({ type: "removeBeat", by: GM, beatId: beat.id }) }, "Remove"),
    ),
    notes,
    ["leg", "reveal", "climax"].includes(beat.kind) && index > current
      ? h(
          "div",
          { class: "actions" },
          beat.prepared
            ? h("span", { class: "meta" }, `Prepared: ${beat.prepared.title} — ${beat.prepared.gm.slice(0, 120)}${beat.prepared.gm.length > 120 ? "…" : ""} (made ready when you advance here)`)
            : h("span", { class: "meta" }, "Nothing prepared."),
          h("button", { type: "button", onclick: () => submit({ type: "prepareBeat", by: GM, beatId: beat.id }) }, beat.prepared ? "Re-roll" : "Prepare an event"),
          beat.prepared ? h("button", { type: "button", onclick: () => edit({ clearPrepared: true }) }, "Clear") : "",
        )
      : "",
  );
}

export function beatsPanel(state: GameState, submit: (a: Action) => void, clock: Clock, now = Date.now()): HTMLElement {
  const m = state.mission;
  if (!m) return h("p", { class: "meta" }, "Beats outline a mission. Generate or write a mission first.");
  const beats = m.beats ?? [];
  const current = m.currentBeat ?? 0;
  const generate = h(
    "button",
    {
      type: "button",
      class: beats.length === 0 ? "primary" : "",
      onclick: () => {
        if (beats.length > 0 && !confirm("Re-outline the beats? Locked beats are kept.")) return;
        submit({ type: "generateBeats", by: GM });
      },
    },
    beats.length === 0 ? "Outline beats for this mission" : "Re-outline (keeps 🔒 beats)",
  );
  const addKind = h("select", { "aria-label": "New beat kind" }, ...options(BEAT_KINDS.map((k): [string, string] => [k, BEAT_LABELS[k]]), ui.addKind));
  addKind.addEventListener("change", () => (ui.addKind = addKind.value as BeatKind));
  const timing = beatTiming(state, clock, now);
  const next = beats[current + 1];
  const total = beats.reduce((n, b) => n + b.minutes, 0);
  return h(
    "div",
    {},
    h(
      "div",
      { class: "actions" },
      generate,
      h("label", { class: "inline" }, "Add ", addKind),
      h(
        "button",
        {
          type: "button",
          onclick: () => {
            const last = beats[beats.length - 1];
            submit({ type: "addBeat", by: GM, kind: ui.addKind, ...(last && { afterId: last.id }) });
          },
        },
        "Add beat",
      ),
      next ? h("button", { type: "button", class: "primary", onclick: () => submit({ type: "advanceBeat", by: GM }) }, `Advance to ${String(current + 2)}. ${next.title}`) : "",
    ),
    timing
      ? h("p", { class: timing.over > 0 ? "meta over" : "meta" }, `Beat ${String(timing.index + 1)} of ${String(beats.length)}: ${String(timing.elapsed)} of ${String(timing.beat.minutes)} minutes. Planned total ${String(total)} minutes. Advancing moves the mission phase with it.`)
      : h("p", { class: "meta" }, "No beats yet. They're optional: an outline with target times that the feed follows."),
    h("ol", { class: "slots beats" }, ...beats.map((b, i) => beatRow(state, b, i, current, submit))),
  );
}

import type { Mirror, PlayerView } from "@friend-computer/core";
import { SYSTEM_ID } from "./constants.js";
import { allSecrets, planActorSync, viewFor, type ActorState } from "./mirror.js";

/**
 * Who knows what in this client (D5, D9):
 * - The GM's client keeps the latest Mirror, writes public data into actors, and sends
 *   each player their own PlayerView by query. Nothing secret is ever put in a document.
 * - A player's client keeps only its own PlayerView, in memory. On reload it asks the GM.
 */
export const VIEW_QUERY = `${SYSTEM_ID}.view`;
export const REQUEST_VIEW_QUERY = `${SYSTEM_ID}.requestView`;

let mirror: Mirror | undefined;
let myView: PlayerView | undefined;
const listeners = new Set<() => void>();

export function onViewChange(fn: () => void): void {
  listeners.add(fn);
}
function changed(): void {
  for (const fn of listeners) fn();
}

/** This client's view: the GM sees every secret shared with any player. */
export function currentView(): PlayerView | undefined {
  if (!game.user.isGM) return myView;
  if (!mirror) return undefined;
  return { playerId: game.user.id, characters: mirror.characters, secrets: allSecrets(mirror), rolls: [] };
}

// --- GM side ---------------------------------------------------------------------------------

let syncing: Promise<void> = Promise.resolve();
let pending: Mirror | undefined;

/** Apply a Mirror from the host. Coalesces bursts: only the latest one is written. */
export function receiveMirror(next: Mirror): void {
  mirror = next;
  pending = next;
  syncing = syncing.then(async () => {
    const m = pending;
    pending = undefined;
    if (!m) return;
    await syncActors(m);
    await pushViews(m);
    changed();
  }).catch((error: unknown) => {
    console.error("friend-computer | mirror sync failed", error);
  });
}

async function syncActors(m: Mirror): Promise<void> {
  const actors: ActorState[] = [...game.actors]
    .filter((a) => a.type === "troubleshooter")
    .map((a) => ({
      id: a.id,
      name: a.name,
      characterId: a.system.characterId ?? "",
      json: a.system.json ?? "",
      ownership: a.ownership,
    }));
  const gmIds = [...game.users].filter((u) => u.isGM).map((u) => u.id);
  const plan = planActorSync(actors, m.characters, gmIds);
  for (const w of plan.create) {
    await Actor.create({ name: w.name, type: "troubleshooter", system: { characterId: w.characterId, json: w.json }, ownership: w.ownership });
  }
  for (const w of plan.update) {
    await game.actors.get(w.actorId)?.update({ name: w.name, "system.json": w.json, ownership: w.ownership });
  }
  for (const id of plan.delete) await game.actors.get(id)?.delete();
}

async function pushViews(m: Mirror): Promise<void> {
  const players = [...game.users].filter((u) => u.active && !u.isGM);
  await Promise.all(
    players.map(async (u) => {
      try {
        await u.query(VIEW_QUERY, viewFor(m, u.id), { timeout: 5000 });
      } catch (error) {
        console.warn(`friend-computer | could not send ${u.name} their view`, error);
      }
    }),
  );
}

/** GM-side handler: a player's client asks for its view (e.g. after a reload). */
export function handleRequestView(_data: unknown, context: QueryContext): PlayerView | null {
  if (!game.user.isGM) return null;
  return viewFor(mirror, context.user.id) ?? null;
}

// --- Player side -------------------------------------------------------------------------------

/** Player-side handler: the GM's client sends this player's view. Accepted only from a GM. */
export function handleView(data: unknown, context: QueryContext): boolean {
  if (game.user.isGM || !context.user.isGM) return false;
  const view = data as PlayerView | null;
  if (!view || view.playerId !== game.user.id) return false;
  myView = view;
  changed();
  return true;
}

export async function requestView(): Promise<void> {
  const gm = game.users.activeGM;
  if (game.user.isGM || !gm) return;
  try {
    const view = (await gm.query(REQUEST_VIEW_QUERY, {}, { timeout: 5000 })) as PlayerView | null;
    if (view && view.playerId === game.user.id) {
      myView = view;
      changed();
    }
  } catch {
    // GM app not open yet; the view arrives when it connects.
  }
}

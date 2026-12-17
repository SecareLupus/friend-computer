import type { Mirror, PlayerView } from "@friend-computer/core";
import { SYSTEM_ID } from "./constants.js";
import { allSecrets, planActorSync, viewFor, type ActorState } from "./mirror.js";
import { partChanges, planScene } from "./scene.js";

/**
 * Who knows what in this client (D5, D9):
 * - The GM's client keeps the latest Mirror, writes public data into actors, and sends
 *   each player their own PlayerView by query. Nothing secret is ever put in a document.
 * - A player's client keeps only its own PlayerView, in memory. On reload it asks the GM.
 */
export const VIEW_QUERY = `${SYSTEM_ID}.view`;
export const REQUEST_VIEW_QUERY = `${SYSTEM_ID}.requestView`;
/** A restricted event's text, sent only to its recipients (whispers are not private). */
export const PRIVATE_QUERY = `${SYSTEM_ID}.private`;
const FEED_MAX = 50;
const feed: string[] = [];

/** This player's private messages this session, newest first. In memory only. */
export function privateFeed(): readonly string[] {
  return feed;
}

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
  const combat = mirror.views[0]?.combat;
  return { playerId: game.user.id, characters: mirror.characters, secrets: allSecrets(mirror), rolls: [], accusations: [], powerUses: [], favours: [], ...(combat !== undefined && { combat }) };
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
    await syncScene(m);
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
      img: a.img,
    }));
  const gmIds = [...game.users].filter((u) => u.isGM).map((u) => u.id);
  const plan = planActorSync(actors, m.characters, gmIds);
  for (const w of plan.create) {
    await Actor.create({ name: w.name, img: w.img, type: "troubleshooter", system: { characterId: w.characterId, json: w.json }, ownership: w.ownership, prototypeToken: { texture: { src: w.img }, actorLink: true } });
  }
  for (const w of plan.update) {
    const actor = game.actors.get(w.actorId);
    const newImg = actor !== undefined && actor.img !== w.img;
    await actor?.update({ name: w.name, "system.json": w.json, ownership: w.ownership, ...(newImg && { img: w.img, "prototypeToken.texture.src": w.img }) });
    // A promotion recolours tokens already placed on Scenes too.
    if (newImg) {
      for (const scene of game.scenes) {
        const tokens = [...scene.tokens].filter((t) => t.actorId === w.actorId && t.texture.src !== w.img).map((t) => ({ _id: t.id, "texture.src": w.img }));
        if (tokens.length > 0) await scene.updateEmbeddedDocuments("Token", tokens).catch((e: unknown) => console.warn("friend-computer | token recolour", e));
      }
    }
  }
  for (const id of plan.delete) await game.actors.get(id)?.delete();
}

/** Last floor the team was put on; a change activates that floor's Scene. */
let activeMap: string | undefined;

/** Create or refresh the Scene for the team's map, from the public map only (D22). Only changed parts are rewritten. */
async function syncScene(m: Mirror): Promise<void> {
  if (!m.map) return;
  const plan = planScene(m.map);
  let scene = [...game.scenes].find((s) => s.getFlag(SYSTEM_ID, "map") === plan.key);
  if (!scene) {
    // A new Scene arrives whole: walls, drawings and part signatures in one create.
    const parts = Object.fromEntries(plan.parts.map((p) => [p.id, p.signature]));
    scene = await Scene.create({
      ...plan.scene,
      walls: plan.parts.flatMap((p) => p.walls),
      drawings: plan.parts.flatMap((p) => p.drawings),
      flags: { [SYSTEM_ID]: { map: plan.key, parts } },
    });
  }
  if (!scene) return;
  // A floor edited to a new size (grid editor): resize first, or walls past the old edge are
  // refused. Never fatal: a client without a canvas throws while redrawing.
  if (scene.width !== plan.scene.width || scene.height !== plan.scene.height) {
    await scene.update({ width: plan.scene.width, height: plan.scene.height }).catch((error: unknown) => console.warn("friend-computer | Scene resize", error));
  }
  const stored = (scene.getFlag(SYSTEM_ID, "parts") ?? {}) as Record<string, string>;
  const { write, remove } = partChanges(plan, stored);
  const ofPart = (c: Iterable<FoundryEmbedded>, ids: ReadonlySet<string>) =>
    [...c].filter((d) => ids.has(String((d.getFlag(SYSTEM_ID, "part") ?? "")))).map((d) => d.id);
  const stale = new Set([...remove, ...write.map((p) => p.id)]);
  if (stale.size > 0) {
    await scene.deleteEmbeddedDocuments("Wall", ofPart(scene.walls, stale));
    await scene.deleteEmbeddedDocuments("Drawing", ofPart(scene.drawings, stale));
  }
  if (write.length > 0) {
    await scene.createEmbeddedDocuments("Wall", write.flatMap((p) => p.walls));
    await scene.createEmbeddedDocuments("Drawing", write.flatMap((p) => p.drawings));
  }
  if (stale.size > 0) {
    // Flag updates merge: drop removed parts by key, then write the current signatures in one go.
    if (remove.length > 0) await scene.update(Object.fromEntries(remove.map((id) => [`flags.${SYSTEM_ID}.parts.-=${id}`, null])));
    await scene.update({ [`flags.${SYSTEM_ID}.parts`]: Object.fromEntries(plan.parts.map((p) => [p.id, p.signature])) });
  }
  if (activeMap !== plan.key) {
    activeMap = plan.key;
    if (!scene.active) await scene.activate();
  }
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

// --- Private messages ------------------------------------------------------------------------

/** GM side: send a line to each recipient's own client. Offline players miss it. */
export async function sendPrivate(playerIds: readonly string[], line: string): Promise<void> {
  await Promise.all(
    playerIds.map(async (id) => {
      const u = game.users.get(id);
      if (!u?.active || u.isGM) return;
      try {
        await u.query(PRIVATE_QUERY, { line }, { timeout: 5000 });
      } catch (error) {
        console.warn(`friend-computer | could not deliver a private message to ${u.name}`, error);
      }
    }),
  );
}

/** Player side: accept private lines only from a GM. */
export function handlePrivate(data: unknown, context: QueryContext): boolean {
  if (game.user.isGM || !context.user.isGM) return false;
  const line = typeof data === "object" && data !== null ? (data as { line?: unknown }).line : undefined;
  if (typeof line !== "string") return false;
  feed.unshift(line.slice(0, 2000));
  feed.length = Math.min(feed.length, FEED_MAX);
  ui.notifications.info(line.length > 120 ? `${line.slice(0, 117)}…` : line);
  changed();
  return true;
}

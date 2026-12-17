import { fullName, type Mirror, type PlayerView, type PublicCharacter } from "@friend-computer/core";
import { SYSTEM_ID } from "./constants.js";

/** A Troubleshooter's token badge: their clearance colour (M3.6; files generated from core). */
export const tokenPath = (c: Pick<PublicCharacter, "clearance">) => `systems/${SYSTEM_ID}/assets/tokens/${c.clearance}.svg`;

/**
 * Pure planning for the Foundry mirror (D9). The GM's client turns each `Mirror` into
 * actor creates, updates and deletes. Only actors this system created (with a
 * characterId) are ever touched; hand-made actors are left alone.
 */

export interface ActorState {
  readonly id: string;
  readonly name: string;
  readonly characterId: string;
  readonly json: string;
  readonly ownership: Readonly<Record<string, number>>;
  /** The actor's image; left out, it is not compared. */
  readonly img?: string;
}

export interface ActorWrite {
  readonly name: string;
  readonly characterId: string;
  readonly json: string;
  readonly ownership: Record<string, number>;
  readonly img: string;
}

export interface SyncPlan {
  readonly create: readonly ActorWrite[];
  readonly update: readonly (ActorWrite & { readonly actorId: string })[];
  readonly delete: readonly string[];
}

const OBSERVER = 2;
const OWNER = 3;

/** Everyone may look at every sheet (its data is public anyway); the owner owns it. */
export function ownershipFor(c: PublicCharacter): Record<string, number> {
  return c.owner !== undefined ? { default: OBSERVER, [c.owner]: OWNER } : { default: OBSERVER };
}

/**
 * `gmIds`: Foundry makes the GM who creates an actor its owner. GMs own everything
 * anyway, so their entries are ignored when deciding whether ownership changed.
 */
export function planActorSync(
  actors: readonly ActorState[],
  characters: readonly PublicCharacter[],
  gmIds: readonly string[] = [],
): SyncPlan {
  const ignore = new Set(gmIds);
  const byCharacter = new Map(actors.filter((a) => a.characterId !== "").map((a) => [a.characterId, a]));
  const create: ActorWrite[] = [];
  const update: (ActorWrite & { actorId: string })[] = [];
  for (const c of characters) {
    const write: ActorWrite = { name: fullName(c), characterId: c.id, json: JSON.stringify(c), ownership: ownershipFor(c), img: tokenPath(c) };
    const actor = byCharacter.get(c.id);
    if (!actor) create.push(write);
    else if (actor.name !== write.name || actor.json !== write.json || (actor.img !== undefined && actor.img !== write.img) || !sameOwnership(actor.ownership, write.ownership, ignore)) {
      update.push({ ...write, actorId: actor.id });
    }
  }
  const live = new Set(characters.map((c) => c.id));
  const remove = [...byCharacter.values()].filter((a) => !live.has(a.characterId)).map((a) => a.id);
  return { create, update, delete: remove };
}

function sameOwnership(a: Readonly<Record<string, number>>, b: Readonly<Record<string, number>>, ignore: ReadonlySet<string>): boolean {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  return [...keys].every((k) => ignore.has(k) || (a[k] ?? 0) === (b[k] ?? 0));
}

/** The view to send a user: theirs if the host made one, else public data only. */
export function viewFor(mirror: Mirror | undefined, playerId: string): PlayerView | undefined {
  if (!mirror) return undefined;
  return (
    mirror.views.find((v) => v.playerId === playerId) ?? { playerId, characters: mirror.characters, secrets: {}, rolls: [], accusations: [], powerUses: [], favours: [] }
  );
}

/** For the GM's own sheets: every secret the host shared with any player. */
export function allSecrets(mirror: Mirror | undefined): PlayerView["secrets"] {
  return Object.assign({}, ...(mirror?.views.map((v) => v.secrets) ?? [])) as PlayerView["secrets"];
}

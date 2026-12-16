import type { Character, CharacterId, SecretSide } from "./character.js";
import type { CombatState } from "./combat.js";
import { publicSeat, type CreationState } from "./creation.js";
import type { Accusation, FavourRequest, PowerUse } from "./consequences.js";
import { redactRoll, type RollView } from "./roll.js";
import { publicFloor, type Floor } from "./map.js";
import { briefingOf, type MissionBriefing } from "./mission.js";
import type { GameState } from "./state.js";
import type { PlayerId } from "./types.js";

/**
 * Per-audience projections of game state (D5, D9). Adapters never get raw GameState:
 * it holds drafts, the RNG and every secret. A VTT stores only `PublicCharacter`s in
 * its shared documents; each `PlayerView` goes to that player's client alone.
 */

/** A character without the naughty side. Safe for any player to see. */
export type PublicCharacter = Omit<Character, "secret">;

export interface PlayerView {
  readonly playerId: PlayerId;
  readonly characters: readonly PublicCharacter[];
  /** Secret sides of the characters this player owns, and only those. */
  readonly secrets: Readonly<Record<CharacterId, SecretSide>>;
  /** Open rolls, plus this player's own secret rolls; all redacted. */
  readonly rolls: readonly RollView[];
  /** Public. */
  readonly combat?: CombatState;
  /** Creation in progress: this player's seat in full, others without society or power. */
  readonly creation?: CreationState;
  /** Public accusations, plus private ones this player made. */
  readonly accusations: readonly Accusation[];
  /** This player's own open power uses and favour requests. */
  readonly powerUses: readonly PowerUse[];
  readonly favours: readonly FavourRequest[];
  /** The issued mission's players' sections (D10). */
  readonly briefing?: MissionBriefing;
  /** Debriefing: whether voting is open, this player's vote, and whether UP can be spent. */
  readonly debrief?: { readonly voting: boolean; readonly myVote?: CharacterId; readonly finished: boolean; readonly upgrades: boolean };
}

/** What a VTT's GM client needs to keep its mirror current. */
export interface Mirror {
  readonly characters: readonly PublicCharacter[];
  /** One view per player who may be connected. */
  readonly views: readonly PlayerView[];
  /** The floor the team is on, with unrevealed secrets removed (D22). */
  readonly map?: PublicMap;
}

/** One floor placed on the map, offsets in squares. */
export interface PlacedFloor {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly floor: Floor;
}

/**
 * What a VTT draws: floors mode is the team's subsector alone; full scale is every
 * generated chunk in place on the sector grid. Secrets removed (D22).
 */
export interface PublicMap {
  readonly sectorCode: string;
  /** Which VTT scene: "<code>/<subsector>" or "<code>/full". */
  readonly key: string;
  readonly name: string;
  /** Map size in squares. */
  readonly width: number;
  readonly height: number;
  readonly current: string;
  readonly floors: readonly PlacedFloor[];
}

export function projectMap(state: GameState): PublicMap | undefined {
  const sector = state.sector;
  const sub = sector?.subsectors.find((s) => s.id === sector.current);
  // GMs drawing their own maps: no Scenes from us (D24).
  if (!sector || !sub?.floor || !state.vtt.manageScenes) return undefined;
  const full = sector.fullScale;
  if (!full) {
    return {
      sectorCode: sector.code,
      key: `${sector.code}/${sub.id}`,
      name: `Sector ${sector.code} — ${sub.name}`,
      width: sub.floor.width,
      height: sub.floor.height,
      current: sub.id,
      floors: [{ id: sub.id, x: 0, y: 0, floor: publicFloor(sub.floor) }],
    };
  }
  return {
    sectorCode: sector.code,
    key: `${sector.code}/full`,
    name: `Sector ${sector.code} (full scale)`,
    width: full.cols * full.chunkSize,
    height: full.rows * full.chunkSize,
    current: sub.id,
    floors: sector.subsectors.flatMap((s) =>
      s.floor ? [{ id: s.id, x: (s.col ?? 0) * full.chunkSize, y: (s.row ?? 0) * full.chunkSize, floor: publicFloor(s.floor) }] : [],
    ),
  };
}

export function publicCharacter(c: Character): PublicCharacter {
  const { secret, ...rest } = c;
  void secret; // dropped on purpose: never leaves the host in a shared projection
  return rest;
}

export function projectPublic(state: GameState): PublicCharacter[] {
  return Object.values(state.characters).map(publicCharacter);
}

export function projectForPlayer(state: GameState, playerId: PlayerId): PlayerView {
  const owned = Object.values(state.characters).filter((c) => c.owner === playerId);
  const ownedIds = new Set(owned.map((c) => c.id));
  return {
    playerId,
    characters: projectPublic(state),
    secrets: Object.fromEntries(owned.map((c) => [c.id, c.secret])),
    rolls: state.rolls.filter((r) => !r.terms.secret || ownedIds.has(r.characterId)).map(redactRoll),
    ...(state.combat !== undefined && { combat: state.combat }),
    ...(state.creation !== undefined && {
      creation: { ...state.creation, seats: state.creation.seats.map((s) => (s.playerId === playerId ? s : publicSeat(s))) },
    }),
    accusations: state.accusations.filter((a) => !a.private || ownedIds.has(a.accuserId)),
    powerUses: state.powerUses.filter((u) => ownedIds.has(u.characterId)),
    favours: state.favours.filter((f) => ownedIds.has(f.characterId)),
    ...(state.mission?.issued === true && { briefing: briefingOf(state.mission, state.characters) }),
    ...(state.run.phase === "debriefing" && {
      debrief: {
        voting: state.debrief?.finished !== true,
        ...(state.debrief?.votes[playerId] !== undefined && { myVote: state.debrief.votes[playerId] }),
        finished: state.debrief?.finished === true,
        upgrades: state.run.upgrades,
      },
    }),
  };
}

/** Views for the given players plus every character owner. */
export function projectMirror(state: GameState, playerIds: readonly PlayerId[]): Mirror {
  const owners = Object.values(state.characters).flatMap((c) => (c.owner !== undefined ? [c.owner] : []));
  const ids = [...new Set([...playerIds, ...owners])];
  const map = projectMap(state);
  return { characters: projectPublic(state), views: ids.map((id) => projectForPlayer(state, id)), ...(map !== undefined && { map }) };
}

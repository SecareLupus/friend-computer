import type { DetailEntry, DetailTable } from "./details.js";
import type { CharacterData, CharacterId, Clearance, Mbd, Skill, Stat, Wound } from "./character.js";
import type { CombatChange, CombatState } from "./combat.js";
import type { CreationTables, DraftPick } from "./creation.js";
import type { RandomTables } from "./random.js";
import type { RunPhase, RunState } from "./run.js";
import type { Floor, FloorLink, MapTables } from "./map.js";
import type { NpcField, NpcTables, Npc } from "./npc.js";
import type { EventKind, EventPack, WhereRequest } from "./event.js";
import type { Area, AssistTimes, Level } from "./assist.js";
import type { Likelihood, OracleEntry } from "./oracle.js";
import type { BeatKind } from "./beats.js";
import type { FailPenalty, ObjectiveScore, RunSummary } from "./debrief.js";
import type { MissionBriefing, MissionPack, SectionAudience } from "./mission.js";
import type { Accusation, Correction, FavourRequest, PowerUse } from "./consequences.js";
import type { RollChange, RollEffect, RollId, RollView } from "./roll.js";

/** Who issued an action. */
export type Issuer =
  | { readonly kind: "gm" }
  | { readonly kind: "player"; readonly playerId: PlayerId };

export type PlayerId = string;
export type ActorId = string;
export type EventId = number;
export type DraftId = number;

/**
 * Excludes the GM from an audience. PLACEHOLDER: modelled in core so adapters and
 * UI can adopt it later; nothing sets it yet. Only player-issued actions may use it.
 */
export interface GmExclusion {
  readonly excludeGm?: true;
}

/**
 * Audience requested on an action (D5). `actor-only` means "only whoever issued
 * this action"; core resolves it, so events never carry it.
 */
export type RequestedAudience =
  | { readonly kind: "gm" }
  | ({ readonly kind: "all" } & GmExclusion)
  | ({ readonly kind: "players"; readonly playerIds: readonly PlayerId[] } & GmExclusion)
  | ({ readonly kind: "actor-only" } & GmExclusion);

/**
 * Audience on an emitted event. Adapters deliver to exactly this set.
 * Invariant: the GM receives every event unless `excludeGm` is set;
 * `gm` means "GM only".
 */
export type Audience =
  | { readonly kind: "gm" }
  | ({ readonly kind: "all" } & GmExclusion)
  | ({ readonly kind: "players"; readonly playerIds: readonly PlayerId[] } & GmExclusion);

export interface NodeRollResult {
  /** Signed NODE (Stat + Skill + equipment). |node| dice are rolled, plus the Computer die. */
  readonly node: number;
  /** The NODE dice, excluding the Computer die. */
  readonly dice: readonly number[];
  readonly computerDie: number;
  readonly treasonStars: number;
  readonly successes: number;
  /** Lowest Computer die face that draws the Computer's attention (6 when Loyal). */
  readonly attentionThreshold: number;
  /** Friend Computer is now paying attention to the area. */
  readonly computerAttention: boolean;
}

// ---------------------------------------------------------------------------
// Events

/** Fields every event carries. `id` is assigned when the event is published. */
interface EventBase {
  readonly id: EventId;
  readonly by: Issuer;
  readonly audience: Audience;
}

/** Events that carry game content and may reach players. These pass the gate (D7). */
export type ContentEvent = EventBase &
  (
    | {
        readonly type: "nodeRolled";
        readonly actorId?: ActorId;
        readonly label?: string;
        readonly result: NodeRollResult;
      }
    | {
        /**
         * A private note. When the sender is a player, adapters show the GM's copy
         * labelled OOC (D6).
         */
        readonly type: "noteSent";
        readonly to: readonly PlayerId[];
        readonly text: string;
      }
    | {
        /**
         * A step of a negotiated roll (D17). The roll is redacted for players: hidden
         * DIFF and secret dice never appear here. Published without a draft: the GM's
         * own click on each step is the sign-off (D7).
         */
        readonly type: "rollUpdated";
        readonly change: RollChange;
        readonly roll: RollView;
      }
    | {
        /** The mission's phase and options (D22). */
        readonly type: "oracleAnswered";
        readonly entry: OracleEntry;
      }
    | {
        /** An Alpha Complex detail drawn for the GM (M3.6). */
        readonly type: "detailRolled";
        readonly entry: DetailEntry;
      }
    | {
        readonly type: "assistUpdated";
        readonly change: string;
      }
    | {
        readonly type: "eventsUpdated";
        readonly change: string;
      }
    | {
        /** A run event's players' line: public, or to one Troubleshooter's owner. */
        readonly type: "eventRan";
        readonly title: string;
        readonly text: string;
        readonly characterId?: CharacterId;
      }
    | {
        readonly type: "npcUpdated";
        readonly change: string;
        readonly npcId: string;
      }
    | {
        readonly type: "debriefUpdated";
        readonly change: "scored" | "voted" | "reset" | "upgraded";
      }
    | {
        /** The debriefing's results. Public. */
        readonly type: "debriefFinished";
        readonly summary: RunSummary;
        readonly upgrades: boolean;
      }
    | {
        readonly type: "missionUpdated";
        readonly change: string;
      }
    | {
        /** The players' sections of the mission (D10). Public. */
        readonly type: "missionIssued";
        readonly briefing: MissionBriefing;
      }
    | {
        /** A bait note leading to a later objective, to its owner only. */
        readonly type: "hookSent";
        readonly characterId: CharacterId;
        readonly text: string;
      }
    | {
        /** A public objective handed out during play (team-wide without a character). */
        readonly type: "objectiveDelivered";
        readonly characterId?: CharacterId;
        readonly text: string;
      }
    | {
        /** A Troubleshooter's secret objectives, to its owner only. */
        readonly type: "objectiveIssued";
        readonly characterId: CharacterId;
        readonly objectives: readonly string[];
      }
    | {
        readonly type: "mapUpdated";
        readonly change: "generated" | "cleared" | "moved" | "rerolled" | "locked" | "revealed" | "edited";
        readonly sectorCode: string;
        readonly subsectorId: string;
        readonly subsectorName?: string;
      }
    | {
        readonly type: "runUpdated";
        readonly change: "phase" | "options" | "started" | "duties";
        readonly run: RunState;
      }
    | {
        /** Character creation. Draft picks are public; details are GM-only and carry no picks. */
        readonly type: "creationUpdated";
        readonly change: "started" | "details" | "drafted" | "finished" | "cancelled";
        readonly mode?: "draft" | "free";
        readonly playerId?: PlayerId;
        readonly pick?: DraftPick;
      }
    | {
        /** Initiative and rounds (p32). Public. `combat` is absent once it ends. */
        readonly type: "combatUpdated";
        readonly change: CombatChange;
        readonly combat?: CombatState;
      }
    | {
        /** Public unless reported privately to the Computer (pp. 45–46). */
        readonly type: "accusationUpdated";
        readonly change: "made" | "upheld" | "backfired" | "dismissed";
        readonly accusation: Accusation;
      }
    | {
        /** The secret power note (p42): only the user and the GM. */
        readonly type: "powerUpdated";
        readonly change: "used" | "closed";
        readonly use: PowerUse;
        readonly note?: string;
      }
    | {
        /** Favour negotiation: only the requester and the GM. */
        readonly type: "favourUpdated";
        readonly change: "requested" | "priced" | "refused" | "accepted" | "declined";
        readonly favour: FavourRequest;
        readonly reason?: string;
      }
  );

export type ContentEventType = ContentEvent["type"];

/** A content event before publication: no id yet. */
export type ContentEventBody = DistributiveOmit<ContentEvent, "id">;

/** A GM-side content event held back until the GM signs off (D7). */
export interface Draft {
  readonly id: DraftId;
  readonly event: ContentEventBody;
}

/** Gate bookkeeping events. Always GM-only. */
export type GateEvent = EventBase &
  (
    | { readonly type: "draftCreated"; readonly draft: Draft }
    | { readonly type: "draftDiscarded"; readonly draftId: DraftId }
    | { readonly type: "autoPublishChanged"; readonly eventType: ContentEventType; readonly enabled: boolean }
    | {
        /** Character data is shown through the mirror (projection), not events; this is the GM's log line. */
        readonly type: "characterChanged";
        readonly characterId: CharacterId;
        readonly change: "created" | "updated" | "deleted";
        readonly name: string;
        readonly reason?: string;
      }
  );

export type GameEvent = ContentEvent | GateEvent;

/** `Omit` that distributes over unions, keeping each member's discriminant. */
export type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

// ---------------------------------------------------------------------------
// Actions

interface ActionBase {
  readonly by: Issuer;
}

export type Action =
  | (ActionBase & {
      readonly type: "rollNode";
      readonly node: number;
      /** 0–5. Widens the Computer die's attention range. Defaults to 0. */
      readonly treasonStars?: number;
      readonly audience: RequestedAudience;
      readonly actorId?: ActorId;
      readonly label?: string;
      /**
       * The GM has already signed off on this output (D7), e.g. they wrote it and hit
       * "send". Skips the draft queue. Ignored on player-issued actions, which are
       * never gated.
       */
      readonly preApproved?: true;
    })
  | (ActionBase & {
      readonly type: "sendNote";
      readonly to: readonly PlayerId[];
      readonly text: string;
      /** See rollNode. */
      readonly preApproved?: true;
    })
  | (ActionBase & { readonly type: "approveDraft"; readonly draftId: DraftId })
  | (ActionBase & { readonly type: "discardDraft"; readonly draftId: DraftId })
  | (ActionBase & {
      readonly type: "setAutoPublish";
      readonly eventType: ContentEventType;
      readonly enabled: boolean;
    })
  // Characters (GM only). Updates replace the whole record; the GM can set any value.
  | (ActionBase & { readonly type: "createCharacter"; readonly data: CharacterData })
  | (ActionBase & {
      readonly type: "updateCharacter";
      readonly characterId: CharacterId;
      readonly data: CharacterData;
      readonly reason?: string;
    })
  | (ActionBase & { readonly type: "deleteCharacter"; readonly characterId: CharacterId })
  // Negotiated rolls (D17, D20). See roll.ts for the sequence.
  | (ActionBase & {
      readonly type: "requestRoll";
      readonly characterId: CharacterId;
      readonly action: string;
      readonly stat: Stat;
      readonly skill: Skill;
      readonly secret: boolean;
      readonly difficulty: number;
      readonly difficultyHidden?: boolean;
      readonly targetId?: CharacterId;
      /** A non-character target, by name. */
      readonly targetNpc?: string;
      /** What success does to the target. Defaults to "none". */
      readonly effect?: RollEffect;
      /** Omit on an attack to work it out from the target's armour and the declared weapons. */
      readonly armour?: number;
      readonly successModifier?: number;
      readonly situational?: number;
    })
  | (ActionBase & { readonly type: "acceptRoll"; readonly rollId: RollId })
  | (ActionBase & {
      readonly type: "counterRoll";
      readonly rollId: RollId;
      readonly stat: Stat;
      readonly skill: Skill;
      readonly secret: boolean;
      readonly reason: string;
    })
  | (ActionBase & {
      readonly type: "answerCounter";
      readonly rollId: RollId;
      readonly accept: boolean;
      /** The GM may change the DIFF when accepting, e.g. if the new Skill fits worse. */
      readonly difficulty?: number;
    })
  | (ActionBase & {
      readonly type: "adjustRoll";
      readonly rollId: RollId;
      readonly terms?: { readonly stat: Stat; readonly skill: Skill; readonly secret: boolean };
      readonly difficulty?: number;
      readonly difficultyHidden?: boolean;
      readonly armour?: number;
      readonly successModifier?: number;
      readonly situational?: number;
    })
  | (ActionBase & { readonly type: "declareGear"; readonly rollId: RollId; readonly gearIds: readonly string[] })
  | (ActionBase & { readonly type: "tellOutcome"; readonly rollId: RollId; readonly outcome: "success" | "failure" })
  | (ActionBase & {
      readonly type: "spendMoxie";
      readonly rollId: RollId;
      readonly characterId: CharacterId;
      readonly count: number;
      readonly direction: "help" | "hinder";
    })
  | (ActionBase & { readonly type: "passMoxie"; readonly rollId: RollId; readonly characterId: CharacterId })
  | (ActionBase & { readonly type: "closeMoxie"; readonly rollId: RollId })
  | (ActionBase & { readonly type: "cancelRoll"; readonly rollId: RollId })
  // Random events (M2.5). GM only.
  | (ActionBase & { readonly type: "setEventPack"; readonly pack: EventPack })
  | (ActionBase & { readonly type: "setEventOptions"; readonly deliveryChance?: number })
  // GM assist (M3, D24). GM only.
  | (ActionBase & { readonly type: "setAssist"; readonly area: Area; readonly pin?: Level | null; readonly settled?: boolean })
  | (ActionBase & { readonly type: "setAssistTimes"; readonly times: Partial<AssistTimes> })
  | (ActionBase & { readonly type: "reviewFloor"; readonly subsectorId: string })
  | (ActionBase & { readonly type: "prepareFloors" })
  | (ActionBase & { readonly type: "askOracle"; readonly question: string; readonly likelihood: Likelihood })
  | (ActionBase & { readonly type: "rollDetail"; readonly table: DetailTable })
  // Beats (M3 Phase C). GM only.
  | (ActionBase & { readonly type: "generateBeats" })
  | (ActionBase & {
      readonly type: "editBeat";
      readonly beatId: string;
      readonly title?: string;
      readonly notes?: string;
      readonly minutes?: number;
      /** A room type id; null clears it. */
      readonly placeTypeId?: string | null;
      readonly locked?: boolean;
      readonly clearPrepared?: boolean;
    })
  | (ActionBase & { readonly type: "addBeat"; readonly kind: BeatKind; readonly afterId?: string; readonly title?: string })
  | (ActionBase & { readonly type: "removeBeat"; readonly beatId: string })
  | (ActionBase & { readonly type: "moveBeat"; readonly beatId: string; readonly delta: number })
  | (ActionBase & { readonly type: "prepareBeat"; readonly beatId: string })
  | (ActionBase & { readonly type: "advanceBeat" })
  | (ActionBase & {
      readonly type: "writeEvent";
      readonly title: string;
      readonly kind: EventKind;
      readonly gm: string;
      readonly players?: string;
      readonly characterId?: CharacterId;
      readonly private?: boolean;
      /** A room or hallway on the team's floor; omit to keep it unplaced, to run whenever. */
      readonly where?: { readonly at: "room" | "hall"; readonly id: string };
    })
  | (ActionBase & { readonly type: "drawEvent"; readonly where: WhereRequest; readonly kinds?: readonly EventKind[]; readonly objectiveSlotId?: string; readonly characterId?: CharacterId; readonly topic?: string })
  | (ActionBase & { readonly type: "rerollEvent"; readonly eventId: string })
  | (ActionBase & { readonly type: "offerEvents"; readonly eventId: string })
  | (ActionBase & { readonly type: "pickEvent"; readonly index: number })
  | (ActionBase & {
      readonly type: "editEvent";
      readonly eventId: string;
      readonly gm?: string;
      readonly players?: string;
      /** null clears it. */
      readonly characterId?: CharacterId | null;
      readonly private?: boolean;
    })
  | (ActionBase & { readonly type: "runEvent"; readonly eventId: string })
  | (ActionBase & { readonly type: "discardEvent"; readonly eventId: string })
  | (ActionBase & { readonly type: "stockFloor" })
  // NPCs (pp. 48–53). GM only.
  | (ActionBase & { readonly type: "generateNpc"; readonly kind: "somebody" | "nobody"; readonly tables: NpcTables; readonly roomTypeId?: string; readonly name?: string; readonly roleId?: string; readonly bot?: boolean })
  | (ActionBase & { readonly type: "rerollNpcField"; readonly npcId: string; readonly field: NpcField; readonly tables: NpcTables })
  | (ActionBase & { readonly type: "editNpc"; readonly npcId: string; readonly patch: Partial<Omit<Npc, "id" | "kind" | "roleId" | "bot">> })
  | (ActionBase & { readonly type: "deleteNpc"; readonly npcId: string })
  | (ActionBase & { readonly type: "createNpc"; readonly kind: "somebody" | "nobody"; readonly name: string; readonly role?: string; readonly clearance?: Clearance; readonly bot?: boolean })
  // Debriefing (pp. 13, 26). GM scores and finishes; players vote and spend their own UP.
  | (ActionBase & {
      readonly type: "scoreDebrief";
      readonly missionMet?: boolean;
      readonly scores?: Readonly<Record<string, { readonly score: ObjectiveScore; readonly penalty?: FailPenalty }>>;
    })
  | (ActionBase & { readonly type: "castVote"; readonly characterId: CharacterId })
  | (ActionBase & { readonly type: "finishDebrief"; readonly winners: readonly CharacterId[] })
  | (ActionBase & { readonly type: "reopenDebrief" })
  | (ActionBase & {
      readonly type: "spendUpgrade";
      readonly characterId: CharacterId;
      readonly buy: { readonly kind: "stat"; readonly stat: Stat } | { readonly kind: "skill"; readonly skill: Skill } | { readonly kind: "clone" };
    })
  | (ActionBase & { readonly type: "setMetaOptions"; readonly carryXp?: boolean; readonly upgrades?: boolean })
  // Missions (D10). GM only.
  | (ActionBase & { readonly type: "setMissionPack"; readonly pack: MissionPack })
  | (ActionBase & {
      readonly type: "generateMission";
      readonly excludeAi: boolean;
      /** Each character's society and service group as content ids (the engine knows the rest). */
      readonly keys: Readonly<Record<CharacterId, Readonly<Partial<Record<"society" | "group", string>>>>>;
      readonly names: readonly string[];
      readonly roomNames: Readonly<Record<string, string>>;
    })
  | (ActionBase & { readonly type: "rerollMissionSlot"; readonly slotId: string })
  | (ActionBase & { readonly type: "offerMissionOptions"; readonly slotId: string })
  | (ActionBase & { readonly type: "pickMissionOption"; readonly slotId: string; readonly index: number })
  | (ActionBase & {
      readonly type: "editMissionSlot";
      readonly slotId: string;
      readonly value?: string;
      readonly locked?: boolean;
      readonly audience?: SectionAudience;
      readonly title?: string;
      readonly visibility?: "public" | "secret";
      readonly delivery?: "briefing" | "later";
    })
  // Missions by hand (M3 Phase D).
  | (ActionBase & { readonly type: "newMission"; readonly title: string; readonly names?: readonly string[] })
  | (ActionBase & {
      readonly type: "addMissionSlot";
      readonly kind: "section" | "objective";
      readonly title: string;
      readonly value?: string;
      readonly audience?: SectionAudience;
      readonly visibility?: "public" | "secret";
      readonly characterId?: CharacterId;
      readonly delivery?: "briefing" | "later";
      /** A bait note leading to it (an objective found in play, for one Troubleshooter). */
      readonly bait?: string;
    })
  | (ActionBase & { readonly type: "removeMissionSlot"; readonly slotId: string })
  | (ActionBase & { readonly type: "moveMissionSlot"; readonly slotId: string; readonly delta: number })
  | (ActionBase & { readonly type: "rerollMission" })
  | (ActionBase & { readonly type: "issueMission" })
  | (ActionBase & { readonly type: "deliverObjective"; readonly slotId: string })
  | (ActionBase & { readonly type: "clearMission" })
  // Sectors and floors (D22). GM only.
  | (ActionBase & {
      readonly type: "generateSector";
      readonly tables: MapTables;
      /** Full scale (D22): a whole sector sized for this many citizens, generated in chunks. Omit for floors. */
      readonly population?: number;
    })
  | (ActionBase & { readonly type: "clearSector" })
  | (ActionBase & { readonly type: "goToSubsector"; readonly subsectorId: string })
  | (ActionBase & { readonly type: "rerollFloor"; readonly subsectorId: string })
  | (ActionBase & { readonly type: "setRoomLocked"; readonly subsectorId: string; readonly roomId: string; readonly locked: boolean })
  | (ActionBase & { readonly type: "revealMapFeature"; readonly subsectorId: string; readonly featureId: string; readonly revealed: boolean })
  // Sectors by hand (M3 Phases D–E). GM only.
  | (ActionBase & { readonly type: "newSector"; readonly tables: MapTables; readonly subsectors: number; readonly code?: string })
  | (ActionBase & {
      readonly type: "setSubsectorRooms";
      readonly subsectorId: string;
      readonly roomTypeIds: readonly string[];
      readonly name?: string;
      readonly links?: readonly FloorLink[];
      /** Lay the floor out again (locked rooms stay). */
      readonly layout: boolean;
    })
  | (ActionBase & { readonly type: "editRoom"; readonly subsectorId: string; readonly roomId: string; readonly name?: string; readonly clearance?: Clearance; readonly typeId?: string; readonly secret?: boolean })
  | (ActionBase & { readonly type: "setFloor"; readonly subsectorId: string; readonly floor: Floor })
  | (ActionBase & { readonly type: "setVttOptions"; readonly manageScenes: boolean })
  // Runs (D22). GM only.
  | (ActionBase & { readonly type: "setRunPhase"; readonly phase: RunPhase })
  | (ActionBase & { readonly type: "setClonesPerMission"; readonly clones: number })
  | (ActionBase & { readonly type: "startNextRun" })
  | (ActionBase & { readonly type: "assignMbds"; readonly assignments: Readonly<Record<CharacterId, Mbd | null>> })
  | (ActionBase & {
      readonly type: "createRandomCharacters";
      /** One per character: a player, or null for GM-controlled. */
      readonly owners: readonly (PlayerId | null)[];
      readonly style: "draft" | "spread";
      readonly tables: RandomTables;
    })
  // Guided creation (pp. 20–23). GM starts and finishes; players fill in their own seat.
  | (ActionBase & {
      readonly type: "startCreation";
      /** Clockwise. Sectors come from the GM (p20: three random letters). */
      readonly seats: readonly { readonly playerId: PlayerId; readonly sector: string }[];
      readonly mode: "draft" | "free";
      readonly tables: CreationTables;
    })
  | (ActionBase & {
      readonly type: "setCreationDetails";
      readonly playerId: PlayerId;
      readonly name?: string;
      readonly serviceGroupId?: string;
      readonly societyId?: string;
      readonly powerId?: string;
      readonly violenceButton?: string;
      readonly treasonButton?: string;
      /** GM only. */
      readonly sector?: string;
    })
  | (ActionBase & { readonly type: "draftSkill"; readonly skill: Skill })
  | (ActionBase & { readonly type: "setFreeSkills"; readonly playerId: PlayerId; readonly ratings: Readonly<Partial<Record<Skill, number>>> })
  | (ActionBase & { readonly type: "finishCreation" })
  | (ActionBase & { readonly type: "cancelCreation" })
  // Combat (p32). GM runs it; players may bump their own Troubleshooter.
  | (ActionBase & {
      readonly type: "startCombat";
      readonly combatants: readonly CombatantSpec[];
      /** Seat (index into combatants) who starts the table order in round 1. */
      readonly startIndex?: number;
    })
  | (ActionBase & { readonly type: "addCombatant"; readonly combatant: CombatantSpec })
  | (ActionBase & { readonly type: "removeCombatant"; readonly combatantId: string })
  | (ActionBase & { readonly type: "setBump"; readonly combatantId: string; readonly bump: number })
  | (ActionBase & { readonly type: "nextRound" })
  | (ActionBase & { readonly type: "setComputerFirst"; readonly value: boolean })
  | (ActionBase & { readonly type: "endCombat" })
  // Consequences (GM): wounds, Moxie, XP, Treason, corrections, clones.
  | (ActionBase & { readonly type: "applyWound"; readonly characterId: CharacterId; readonly wound: Wound | "generic"; readonly reason?: string })
  | (ActionBase & { readonly type: "healWounds"; readonly characterId: CharacterId; readonly count: number; readonly reason?: string })
  | (ActionBase & { readonly type: "adjustMoxie"; readonly characterId: CharacterId; readonly delta: number; readonly reason?: string })
  | (ActionBase & { readonly type: "startLosingIt"; readonly characterId: CharacterId; readonly button: string })
  | (ActionBase & { readonly type: "adjustXp"; readonly characterId: CharacterId; readonly delta: number; readonly reason?: string })
  | (ActionBase & { readonly type: "adjustTreason"; readonly characterId: CharacterId; readonly delta: number; readonly reason?: string })
  | (ActionBase & {
      readonly type: "applyCorrection";
      readonly characterId: CharacterId;
      readonly correction: Correction;
      /** XP for a fine. */
      readonly amount?: number;
      /** The new Violence button from public hating. */
      readonly button?: string;
      readonly note?: string;
    })
  | (ActionBase & { readonly type: "newClone"; readonly characterId: CharacterId })
  // Accusations (pp. 45–46): any player; the GM rules.
  | (ActionBase & {
      readonly type: "accuse";
      readonly accuserId: CharacterId;
      readonly accusedId: CharacterId;
      readonly charge: string;
      readonly evidence?: string;
      readonly private?: boolean;
    })
  | (ActionBase & {
      readonly type: "resolveAccusation";
      readonly accusationId: number;
      readonly verdict: "upheld" | "backfired" | "dismissed";
      readonly stars?: number;
    })
  // Mutant powers (p42) and favours (pp. 31, 84, 93): player → GM only.
  | (ActionBase & {
      readonly type: "usePower";
      readonly characterId: CharacterId;
      readonly target: string;
      readonly moxie: number;
      readonly cover: string;
    })
  | (ActionBase & { readonly type: "closePower"; readonly powerUseId: number; readonly note?: string })
  | (ActionBase & {
      readonly type: "requestFavour";
      readonly characterId: CharacterId;
      readonly source: "serviceGroup" | "secretSociety";
      readonly request: string;
      /** From the menu: its usual price (M3.6). */
      readonly typicalCost?: number;
    })
  | (ActionBase & { readonly type: "priceFavour"; readonly favourId: number; readonly cost: number })
  | (ActionBase & { readonly type: "refuseFavour"; readonly favourId: number; readonly reason?: string })
  | (ActionBase & { readonly type: "acceptFavour"; readonly favourId: number })
  | (ActionBase & { readonly type: "declineFavour"; readonly favourId: number });

/** A combatant to add: a character, or a named NPC with a clearance. */
export type CombatantSpec =
  | { readonly characterId: CharacterId; readonly name?: never; readonly clearance?: never }
  | { readonly characterId?: never; readonly name: string; readonly clearance: Clearance };

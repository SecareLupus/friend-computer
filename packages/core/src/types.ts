import type { CharacterData, CharacterId, Skill, Stat } from "./character.js";
import type { RollChange, RollId, RollView } from "./roll.js";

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
  | (ActionBase & { readonly type: "cancelRoll"; readonly rollId: RollId });

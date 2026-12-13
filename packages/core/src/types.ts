/** Who issued an action. */
export type Issuer =
  | { readonly kind: "gm" }
  | { readonly kind: "player"; readonly playerId: PlayerId };

export type PlayerId = string;
export type ActorId = string;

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

export type Action =
  | {
      readonly type: "rollNode";
      readonly by: Issuer;
      readonly node: number;
      /** 0–4. Widens the Computer die's attention range. Defaults to 0. */
      readonly treasonStars?: number;
      readonly audience: RequestedAudience;
      readonly actorId?: ActorId;
      readonly label?: string;
    };

export type GameEvent =
  | {
      readonly id: number;
      readonly type: "nodeRolled";
      readonly by: Issuer;
      readonly audience: Audience;
      readonly actorId?: ActorId;
      readonly label?: string;
      readonly result: NodeRollResult;
    };

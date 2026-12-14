import { reachesPlayers, resolveAudience } from "./audience.js";
import { rollNodeDice } from "./node.js";
import type { GameState } from "./state.js";
import type { Action, ContentEventBody, DistributiveOmit, Draft, GameEvent, GateEvent, Issuer } from "./types.js";

export type ApplyResult =
  | { readonly ok: true; readonly state: GameState; readonly events: readonly GameEvent[] }
  | { readonly ok: false; readonly error: string };

const GM: Issuer = { kind: "gm" };

/** Longest accepted note, in characters. */
export const MAX_NOTE_LENGTH = 2000;

/**
 * The only way to change game state (D3). Pure: does not mutate `state`, and the same
 * state + action always gives the same result. Invalid actions return `ok: false`
 * and leave state untouched.
 */
export function apply(state: GameState, action: Action): ApplyResult {
  switch (action.type) {
    case "rollNode": {
      const audience = resolveAudience(action.audience, action.by);
      if (typeof audience === "string") return fail(audience);
      const rolled = rollNodeDice(state.rng, action.node, action.treasonStars ?? 0);
      if (typeof rolled === "string") return fail(rolled);
      const body: ContentEventBody = {
        type: "nodeRolled",
        by: action.by,
        audience,
        ...(action.actorId !== undefined && { actorId: action.actorId }),
        ...(action.label !== undefined && { label: action.label }),
        result: rolled.result,
      };
      return route({ ...state, rng: rolled.rng }, body, action.preApproved === true);
    }
    case "sendNote": {
      const text = action.text.trim();
      if (text.length === 0) return fail("note text must not be empty");
      if (text.length > MAX_NOTE_LENGTH) return fail(`note text must be at most ${String(MAX_NOTE_LENGTH)} characters`);
      const to = [...new Set(action.to)];
      if (to.length === 0) return fail("note must have at least one recipient");
      // The sender keeps a copy; the GM sees every note (D5, D6).
      const playerIds = action.by.kind === "player" ? [...new Set([...to, action.by.playerId])] : to;
      const body: ContentEventBody = { type: "noteSent", by: action.by, audience: { kind: "players", playerIds }, to, text };
      return route(state, body, action.preApproved === true);
    }
    case "approveDraft": {
      if (action.by.kind !== "gm") return fail("only the GM can approve drafts");
      const draft = state.gate.drafts.find((d) => d.id === action.draftId);
      if (!draft) return fail(`no draft with id ${String(action.draftId)}`);
      const s = withoutDraft(state, draft.id);
      return publish(s, [draft.event]);
    }
    case "discardDraft": {
      if (action.by.kind !== "gm") return fail("only the GM can discard drafts");
      if (!state.gate.drafts.some((d) => d.id === action.draftId)) {
        return fail(`no draft with id ${String(action.draftId)}`);
      }
      return gateEvent(withoutDraft(state, action.draftId), { type: "draftDiscarded", draftId: action.draftId });
    }
    case "setAutoPublish": {
      if (action.by.kind !== "gm") return fail("only the GM can change auto-publish rules");
      const others = state.gate.autoPublish.filter((t) => t !== action.eventType);
      const autoPublish = action.enabled ? [...others, action.eventType] : others;
      const s = { ...state, gate: { ...state.gate, autoPublish } };
      return gateEvent(s, { type: "autoPublishChanged", eventType: action.eventType, enabled: action.enabled });
    }
  }
}

function fail(error: string): ApplyResult {
  return { ok: false, error };
}

/**
 * Approval gate (D7). A content event is held as a draft only if all of:
 * the GM issued it, it reaches players, it is not pre-approved, and its type has no
 * standing auto-publish rule. Otherwise it is published immediately.
 */
function route(state: GameState, body: ContentEventBody, preApproved: boolean): ApplyResult {
  const gated =
    body.by.kind === "gm" &&
    reachesPlayers(body.audience) &&
    !preApproved &&
    !state.gate.autoPublish.includes(body.type);
  if (!gated) return publish(state, [body]);

  const draft: Draft = { id: state.gate.nextDraftId, event: body };
  const s: GameState = {
    ...state,
    gate: { ...state.gate, drafts: [...state.gate.drafts, draft], nextDraftId: draft.id + 1 },
  };
  return gateEvent(s, { type: "draftCreated", draft });
}

/** Assign ids in publication order and emit. */
function publish(state: GameState, bodies: readonly ContentEventBody[]): ApplyResult {
  let nextEventId = state.nextEventId;
  const events = bodies.map((b) => ({ ...b, id: nextEventId++ }) as GameEvent);
  return { ok: true, state: { ...state, nextEventId }, events };
}

/** Emit a GM-only gate bookkeeping event. */
function gateEvent(state: GameState, body: DistributiveOmit<GateEvent, "id" | "by" | "audience">): ApplyResult {
  const event = { ...body, id: state.nextEventId, by: GM, audience: { kind: "gm" } } as GateEvent;
  return { ok: true, state: { ...state, nextEventId: state.nextEventId + 1 }, events: [event] };
}

function withoutDraft(state: GameState, draftId: number): GameState {
  return { ...state, gate: { ...state.gate, drafts: state.gate.drafts.filter((d) => d.id !== draftId) } };
}

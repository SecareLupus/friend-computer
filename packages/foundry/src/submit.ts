import type { Action, DistributiveOmit, Issuer, SubmitResult } from "@friend-computer/core";
import type { GmBridge } from "./bridge.js";
import { SUBMIT_QUERY, SUBMIT_TIMEOUT_MS } from "./constants.js";

/** An action as a client builds it. `by` is always stamped by the GM client. */
export type UnstampedAction = DistributiveOmit<Action, "by">;

/**
 * Submit from any client. The GM goes straight to the bridge; a player asks the active
 * GM's client via a Foundry user query, which carries the authenticated sender.
 */
export async function submitAction(action: UnstampedAction, bridge: GmBridge, offline: string): Promise<SubmitResult> {
  if (game.user.isGM) return bridge.submit({ ...action, by: { kind: "gm" } } as Action);
  const gm = game.users.activeGM;
  if (!gm) return { ok: false, error: offline };
  try {
    const reply = await gm.query(SUBMIT_QUERY, { action }, { timeout: SUBMIT_TIMEOUT_MS });
    return isSubmitResult(reply) ? reply : { ok: false, error: offline };
  } catch {
    return { ok: false, error: offline };
  }
}

/**
 * GM-side query handler. Identity comes from Foundry's authenticated sender, never
 * from the payload (adapter contract rule 1): any `by` the client sent is replaced.
 */
export function handleSubmitQuery(bridge: GmBridge, offline: () => string) {
  return (data: unknown, context: QueryContext): Promise<SubmitResult> => {
    if (!game.user.isGM) return Promise.resolve({ ok: false, error: offline() });
    const action = typeof data === "object" && data !== null ? (data as { action?: unknown }).action : undefined;
    if (typeof action !== "object" || action === null || typeof (action as { type?: unknown }).type !== "string") {
      return Promise.resolve({ ok: false, error: "malformed action" });
    }
    const by: Issuer = context.user.isGM ? { kind: "gm" } : { kind: "player", playerId: context.user.id };
    return bridge.submit({ ...(action as UnstampedAction), by } as Action);
  };
}

function isSubmitResult(v: unknown): v is SubmitResult {
  return typeof v === "object" && v !== null && typeof (v as { ok?: unknown }).ok === "boolean";
}

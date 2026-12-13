import type { Audience, Issuer, RequestedAudience } from "./types.js";

/** Resolve a requested audience against its issuer. Returns an error string if invalid. */
export function resolveAudience(requested: RequestedAudience, by: Issuer): Audience | string {
  const excludeGm = "excludeGm" in requested && requested.excludeGm === true;
  if (excludeGm && by.kind === "gm") return "excludeGm is only valid on player-issued actions";
  const exclusion = excludeGm ? { excludeGm: true as const } : {};
  switch (requested.kind) {
    case "gm":
      return { kind: "gm" };
    case "all":
      return { kind: "all", ...exclusion };
    case "players":
      if (requested.playerIds.length === 0) return "audience.playerIds must not be empty";
      return { kind: "players", playerIds: [...new Set(requested.playerIds)], ...exclusion };
    case "actor-only":
      return by.kind === "gm" ? { kind: "gm" } : { kind: "players", playerIds: [by.playerId], ...exclusion };
  }
}

/** True if the audience reaches at least one player. */
export function reachesPlayers(audience: Audience): boolean {
  return audience.kind !== "gm";
}

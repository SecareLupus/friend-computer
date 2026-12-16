import type { GameEvent } from "@friend-computer/core";

/**
 * The console's wall clock for pacing (M3, D24). Engine state has no time, so replays stay
 * pure; the console notes when it saw things. Events seen at connection count as "now",
 * so a reconnect never makes everything look overdue.
 */
export class Clock {
  /** When the console started watching. */
  readonly started: number;
  lastEventRan: number;
  lastDelivery: number;
  /** When the current phase began (as seen). */
  phaseSince: number;
  /** When the mission entered its play (the Mission phase, or the first beat after Outfitting). */
  playSince: number | undefined;
  /** When the current beat began (as seen). */
  beatSince: number;
  /** Character id → last time it had the spotlight. */
  readonly spotlight = new Map<string, number>();

  constructor(now: number) {
    this.started = now;
    this.lastEventRan = now;
    this.lastDelivery = now;
    this.phaseSince = now;
    this.beatSince = now;
  }

  note(events: readonly GameEvent[], now: number): void {
    for (const e of events) {
      switch (e.type) {
        case "eventRan":
          this.lastEventRan = now;
          if (e.characterId !== undefined) this.spotlight.set(e.characterId, now);
          break;
        case "objectiveIssued":
        case "objectiveDelivered":
          this.lastDelivery = now;
          if (e.characterId !== undefined) this.spotlight.set(e.characterId, now);
          break;
        case "rollUpdated":
          this.spotlight.set(e.roll.characterId, now);
          break;
        case "runUpdated":
          if (e.change === "phase" || e.change === "started") {
            this.phaseSince = now;
            if (e.run.phase === "mission" && this.playSince === undefined) this.playSince = now;
            if (e.change === "started") this.playSince = undefined;
          }
          break;
        case "missionUpdated":
          if (e.change === "beat") this.beatSince = now;
          break;
        default:
          break;
      }
    }
  }

  /** Minutes since a time. */
  static minutes(since: number, now: number): number {
    return Math.floor((now - since) / 60000);
  }
}

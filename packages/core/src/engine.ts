import { applyDetailAction } from "./details.js";
import { reachesPlayers, resolveAudience } from "./audience.js";
import { validateCharacterData } from "./character.js";
import { applyCombatAction } from "./combat.js";
import { applyCreationAction, MAX_SEATS } from "./creation.js";
import { randomTeam, validRandomTables } from "./random.js";
import { RngCursor } from "./rng.js";
import { applyRunAction } from "./run.js";
import { applySectorAction, prepareNextFloors } from "./sector-actions.js";
import { applyMissionAction } from "./mission.js";
import { applyNpcAction } from "./npc.js";
import { applyEventAction, findEvent, fireTriggers, pruneQueue, restock } from "./event.js";
import { applyAssistAction, assistLevels, trackAssist } from "./assist.js";
import { applyOracleAction } from "./oracle.js";
import { applyBeatAction } from "./beats.js";
import { applySectorEdit } from "./sector-edit.js";
import { applyDebriefAction } from "./debrief.js";
import { applyConsequence, applyRollEffect, type CharacterLog } from "./consequences.js";
import { rollNodeDice } from "./node.js";
import { applyRollAction, redactRoll } from "./roll.js";
import type { GameState } from "./state.js";
import type { Action, Audience, ContentEventBody, DistributiveOmit, Draft, GameEvent, GateEvent, Issuer } from "./types.js";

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
  const r = applyAction(state, action);
  if (!r.ok) return r;
  // Triggers prepare events, queued until run or moot (D24).
  return { ...r, state: pruneQueue(fireTriggers(state, trackAssist(r.state, action), action)) };
}

function applyAction(state: GameState, action: Action): ApplyResult {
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
    case "createCharacter": {
      if (action.by.kind !== "gm") return fail("only the GM can create characters");
      const data = validateCharacterData(action.data);
      if (typeof data === "string") return fail(data);
      const id = `c${String(state.nextCharacterId)}`;
      const s: GameState = {
        ...state,
        characters: { ...state.characters, [id]: { ...data, id } },
        nextCharacterId: state.nextCharacterId + 1,
      };
      return gateEvent(s, { type: "characterChanged", characterId: id, change: "created", name: data.name });
    }
    case "updateCharacter": {
      if (action.by.kind !== "gm") return fail("only the GM can change characters");
      if (!state.characters[action.characterId]) return fail(`no character ${action.characterId}`);
      const data = validateCharacterData(action.data);
      if (typeof data === "string") return fail(data);
      if (action.reason !== undefined && action.reason.length > 300) return fail("reason must be at most 300 characters");
      const s: GameState = { ...state, characters: { ...state.characters, [action.characterId]: { ...data, id: action.characterId } } };
      return gateEvent(s, {
        type: "characterChanged",
        characterId: action.characterId,
        change: "updated",
        name: data.name,
        ...(action.reason !== undefined && action.reason.trim() !== "" && { reason: action.reason.trim() }),
      });
    }
    case "deleteCharacter": {
      if (action.by.kind !== "gm") return fail("only the GM can delete characters");
      const c = state.characters[action.characterId];
      if (!c) return fail(`no character ${action.characterId}`);
      if (state.rolls.some((r) => r.characterId === c.id || r.targetId === c.id)) {
        return fail(`${c.name} is in a roll in progress; cancel it first`);
      }
      const characters = Object.fromEntries(Object.entries(state.characters).filter(([id]) => id !== c.id));
      return gateEvent({ ...state, characters }, { type: "characterChanged", characterId: c.id, change: "deleted", name: c.name });
    }
    case "requestRoll":
    case "acceptRoll":
    case "counterRoll":
    case "answerCounter":
    case "adjustRoll":
    case "declareGear":
    case "tellOutcome":
    case "spendMoxie":
    case "passMoxie":
    case "closeMoxie":
    case "cancelRoll": {
      const step = applyRollAction(state, action);
      if (typeof step === "string") return fail(step);
      const owner = step.state.characters[step.roll.characterId]?.owner ?? state.characters[step.roll.characterId]?.owner;
      // Open rolls are public. Secret rolls reach only the roller's player (D17).
      const audience: Audience = !step.roll.terms.secret
        ? { kind: "all" }
        : owner !== undefined
          ? { kind: "players", playerIds: [owner] }
          : { kind: "gm" };
      let s = step.state;
      let log: CharacterLog[] = [];
      // A Computer symbol on a combat roll: the Computer acts first next round (p32).
      if (action.type === "declareGear" && s.combat && step.roll.dice?.computerAttention) {
        s = { ...s, combat: { ...s.combat, computerFirstNext: true } };
      }
      if (action.type === "closeMoxie") ({ state: s, log } = applyRollEffect(s, step.roll));
      const content: ContentEventBody[] = [{ type: "rollUpdated", by: action.by, audience, change: action.type, roll: redactRoll(step.roll) }];
      return emit(s, content, log);
    }
    case "setMissionPack":
    case "generateMission":
    case "rerollMissionSlot":
    case "offerMissionOptions":
    case "pickMissionOption":
    case "editMissionSlot":
    case "rerollMission":
    case "issueMission":
    case "deliverObjective":
    case "newMission":
    case "addMissionSlot":
    case "removeMissionSlot":
    case "moveMissionSlot":
    case "clearMission": {
      const step = applyMissionAction(state, action);
      if (typeof step === "string") return fail(step);
      // At Pacing Lead a new mission comes with its beat outline (D24).
      if (action.type === "generateMission" && step.state.mission && assistLevels(step.state).pacing === "lead") {
        const b = applyBeatAction(step.state, { type: "generateBeats", by: action.by });
        if (typeof b !== "string") return emit(b.state, step.content, []);
      }
      return emit(step.state, step.content, []);
    }
    case "generateSector":
    case "clearSector":
    case "goToSubsector":
    case "rerollFloor":
    case "setRoomLocked":
    case "revealMapFeature": {
      const step = applySectorAction(state, action);
      if (typeof step === "string") return fail(step);
      // New or changed floors get stocked with events (D23).
      const change = action.type === "generateSector" ? "generated" : action.type === "goToSubsector" ? "moved" : action.type === "rerollFloor" ? "rerolled" : undefined;
      // At Lead the team's next floors are prepared ahead, as obligations (D24).
      const prepared = (change === "generated" || change === "moved") && assistLevels(step.state).sector === "lead" ? prepareNextFloors(step.state) : step.state;
      const stocked = change !== undefined ? restock(prepared, change, prepared.sector?.current) : prepared;
      return emit(stocked, step.content, []);
    }
    case "setAssist":
    case "setAssistTimes":
    case "reviewFloor": {
      const step = applyAssistAction(state, action);
      if (typeof step === "string") return fail(step);
      return emit(step.state, step.content, []);
    }
    case "generateBeats":
    case "editBeat":
    case "addBeat":
    case "removeBeat":
    case "moveBeat":
    case "prepareBeat":
    case "advanceBeat": {
      const step = applyBeatAction(state, action);
      if (typeof step === "string") return fail(step);
      return emit(step.state, step.content, []);
    }
    case "newSector":
    case "setSubsectorRooms":
    case "editRoom":
    case "setFloor": {
      const step = applySectorEdit(state, action);
      if (typeof step === "string") return fail(step);
      return emit(step.state, step.content, []);
    }
    case "setVttOptions": {
      if (action.by.kind !== "gm") return fail("only the GM sets VTT options");
      return emit({ ...state, vtt: { manageScenes: action.manageScenes === true } }, [{ type: "assistUpdated", by: action.by, audience: { kind: "gm" }, change: "vtt" }], []);
    }
    case "rollDetail": {
      const step = applyDetailAction(state, action);
      if (typeof step === "string") return fail(step);
      return emit(step.state, step.content, []);
    }
    case "askOracle": {
      const step = applyOracleAction(state, action);
      if (typeof step === "string") return fail(step);
      return emit(step.state, step.content, []);
    }
    case "prepareFloors": {
      if (action.by.kind !== "gm") return fail("only the GM maps the sector");
      if (!state.sector) return fail("generate a sector first");
      const next = restock(prepareNextFloors(state), "moved");
      return emit(next, [{ type: "mapUpdated", by: action.by, audience: { kind: "gm" }, change: "generated", sectorCode: state.sector.code, subsectorId: state.sector.current }], []);
    }
    case "setEventPack":
    case "setEventOptions":
    case "writeEvent":
    case "drawEvent":
    case "rerollEvent":
    case "offerEvents":
    case "pickEvent":
    case "editEvent":
    case "runEvent":
    case "discardEvent":
    case "stockFloor": {
      const step = applyEventAction(state, action);
      if (typeof step === "string") return fail(step);
      // A delivery event is the moment the objective is found: running it delivers it (D23).
      const card = action.type === "runEvent" ? findEvent(state.events, action.eventId) : undefined;
      const slot = card?.objectiveSlotId !== undefined ? step.state.mission?.slots.find((s) => s.id === card.objectiveSlotId) : undefined;
      if (slot && slot.delivered !== true) {
        const d = applyMissionAction(step.state, { type: "deliverObjective", by: action.by, slotId: slot.id });
        if (typeof d === "string") return fail(d);
        return emit(d.state, [...step.content, ...d.content], []);
      }
      return emit(step.state, step.content, []);
    }
    case "generateNpc":
    case "rerollNpcField":
    case "editNpc":
    case "createNpc":
    case "deleteNpc": {
      const step = applyNpcAction(state, action);
      if (typeof step === "string") return fail(step);
      return emit(step.state, step.content, []);
    }
    case "scoreDebrief":
    case "castVote":
    case "finishDebrief":
    case "reopenDebrief":
    case "spendUpgrade": {
      const step = applyDebriefAction(state, action);
      if (typeof step === "string") return fail(step);
      return emit(step.state, step.content, step.log);
    }
    case "setMetaOptions":
    case "setRunPhase":
    case "setClonesPerMission":
    case "startNextRun":
    case "assignMbds": {
      const step = applyRunAction(state, action);
      if (typeof step === "string") return fail(step);
      return emit(step.state, step.content, step.log);
    }
    case "createRandomCharacters": {
      if (action.by.kind !== "gm") return fail("only the GM creates characters");
      if (action.style !== "draft" && action.style !== "spread") return fail("style must be draft or spread");
      if (action.owners.length < 1 || action.owners.length > MAX_SEATS) return fail(`make 1–${String(MAX_SEATS)} characters at once`);
      const owned = action.owners.filter((o): o is string => o !== null);
      if (new Set(owned).size !== owned.length || !owned.every((o) => typeof o === "string" && o.length > 0 && o.length <= 60)) return fail("each player gets one character");
      if (!validRandomTables(action.tables)) return fail("invalid random tables");
      const rng = new RngCursor(state.rng);
      const team = randomTeam(rng, action.tables, action.owners.map((o) => o ?? undefined), action.style);
      let s: GameState = { ...state, rng: rng.state };
      const log: CharacterLog[] = [];
      for (const data of team) {
        const id = `c${String(s.nextCharacterId)}`;
        s = { ...s, characters: { ...s.characters, [id]: { ...data, id, clonesRemaining: state.run.clonesPerMission - 1 } }, nextCharacterId: s.nextCharacterId + 1 };
        log.push({ characterId: id, name: data.name, reason: "random Troubleshooter" });
      }
      return emit(s, [], log);
    }
    case "startCreation":
    case "setCreationDetails":
    case "draftSkill":
    case "setFreeSkills":
    case "finishCreation":
    case "cancelCreation": {
      const step = applyCreationAction(state, action);
      if (typeof step === "string") return fail(step);
      const result = emit(step.state, step.content, []);
      if (!result.ok) return result;
      let nextEventId = result.state.nextEventId;
      const created: GameEvent[] = step.created.map((c) => ({
        type: "characterChanged",
        id: nextEventId++,
        by: GM,
        audience: { kind: "gm" },
        characterId: c.id,
        change: "created",
        name: c.name,
        reason: "guided creation",
      }));
      return { ok: true, state: { ...result.state, nextEventId }, events: [...result.events, ...created] };
    }
    case "startCombat":
    case "addCombatant":
    case "removeCombatant":
    case "setBump":
    case "nextRound":
    case "setComputerFirst":
    case "endCombat": {
      const next = applyCombatAction(state, action);
      if (typeof next === "string") return fail(next);
      const body: ContentEventBody = {
        type: "combatUpdated",
        by: action.by,
        audience: { kind: "all" },
        change: action.type,
        ...(next.combat !== undefined && { combat: next.combat }),
      };
      return emit(next, [body], []);
    }
    case "applyWound":
    case "healWounds":
    case "adjustMoxie":
    case "startLosingIt":
    case "adjustXp":
    case "adjustTreason":
    case "applyCorrection":
    case "newClone":
    case "accuse":
    case "resolveAccusation":
    case "usePower":
    case "closePower":
    case "requestFavour":
    case "priceFavour":
    case "refuseFavour":
    case "acceptFavour":
    case "declineFavour": {
      const step = applyConsequence(state, action);
      if (typeof step === "string") return fail(step);
      return emit(step.state, step.content, step.log);
    }
  }
  // Actions arrive over the network, so the type may be anything at runtime.
  return fail(`unknown action type ${String((action as { type: unknown }).type)}`);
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

/**
 * Publish content events (no draft: they come from a GM click or a player's own action,
 * D7) followed by GM-only log lines for each changed character.
 */
function emit(state: GameState, content: readonly ContentEventBody[], log: readonly CharacterLog[]): ApplyResult {
  let nextEventId = state.nextEventId;
  const events: GameEvent[] = content.map((b) => ({ ...b, id: nextEventId++ }) as GameEvent);
  for (const l of log) {
    events.push({
      type: "characterChanged",
      id: nextEventId++,
      by: GM,
      audience: { kind: "gm" },
      characterId: l.characterId,
      change: "updated",
      name: l.name,
      reason: l.reason,
    });
  }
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

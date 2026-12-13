# Decisions

Durable decisions for friend-computer. Each entry: what was decided, and why.
Status is **Accepted** unless marked **Proposed** (awaiting sign-off).

---

## D1 — Not built on Crucible

Crucible's license (Crucible Game System License v0.12.0) forbids releasing a fork
(§6) and limits copying its code to what is needed to work *with* Crucible (§4.1).
Its value is a fantasy combat engine; Paranoia shares almost none of it.
Crucible may be read as a reference for idiomatic Foundry patterns; no code is copied.

## D2 — Our own Foundry system, not the community one

We write our own Foundry game system rather than extending
`OtherwiseJunk/ParanoiaPerfectEditionSystem-foundryvtt`. Rules live in our core,
so the Foundry side should be a thin adapter we control.

## D3 — Platform-agnostic core with thin adapters

- `core` is pure TypeScript: no DOM, no network, no storage, no Foundry imports.
- All rules go through `apply(state, action) → { state, events[] }`.
- Adapters (Foundry, GM app, future VTTs) persist state and deliver events. They
  contain no rules.
- All randomness comes from a seeded RNG passed in, so results are reproducible
  and testable.

## D4 — Target edition: Paranoia: Perfect Edition (Mongoose)

## D5 — Every event carries an audience

Audiences: `gm`, `all`, `players[...]`, `actor-only`. Hidden rolls, treason reports,
Computer-die results and secret society orders are events with a restricted audience.
Each adapter maps audiences onto its own tools (Foundry: whispers, blind rolls,
socket messages; GM app: a GM-only panel).

## D6 — The GM sees player-to-player notes, labelled OOC

Player-to-player notes are always delivered to the GM as well, marked
**OOC: use to inform the narrative, not to metagame against the players.**

## D7 — GM approval gate

Nothing reaches players unless the GM has signed off: authored by hand, loaded from a
file, or generated (including by AI). Every GM-side output starts as a **Draft** and
needs a GM trigger to publish.

- The GM can sign off in advance: on specific content (a scripted briefing) or with
  standing rules ("auto-publish Computer-die results").
- Player actions (their own rolls, their notes) are **not** gated; gating them would
  stall play.

## D8 — The GM app is the hub; AI connects only to it

The companion service (LLM providers, API keys, book ingest/RAG) talks only to the
GM app. Foundry receives approved output only. API keys and books never reach
Foundry or player browsers.

## D9 — The GM app is the single authority; Foundry is an I/O device

The GM app holds the only canonical game state and runs the only engine instance.
Foundry:

- **Input:** forwards player and GM actions (roll requests, notes, sheet edits) to the
  GM app. It never applies rules itself.
- **Output:** shows what the GM app sends: chat for each audience, and Foundry
  documents (actors, journals, scenes) as a **read-only mirror** of engine state.

Consequences:

- One state store, so no sync or conflict resolution.
- If the GM app is closed, sheets still display the last mirrored state, but actions
  are refused in-fiction ("Friend Computer is offline"). They are not queued.
- The mirror is rebuilt from the GM app on reconnect; Foundry data is never merged back.

Alternative considered: embed `core` in Foundry so it plays without the GM app. That
would not duplicate rules code (same package), but it creates two state stores that
must sync after a disconnect. Rejected for now; can be revisited later by adding an
"offline authority" mode without changing `core`.

### Revisit later: standalone Foundry play with resync

Desmond wants to come back to this: let a game continue in Foundry while the GM app
is unreachable, then resync on reconnect. Questions to answer then: which side wins
on conflict, whether `core` runs in the GM's Foundry client as a temporary authority,
and how the action log is replayed into the GM app. Not before M1 is playable.

## D10 — Mission generator follows the Super Mission Generator design

Port the weighted, seeded grammar approach of `tra38/Paranoia_Super_Mission_Generator`
(code is MIT) into `core`, adding lock, re-roll and pick-one-of-N per slot.
Its content is drawn from Paranoia XP books and partly AI-generated, so:

- Its content is treated as a **user-supplied pack**, never shipped by us.
- The importer can exclude entries flagged as AI-generated.
- Grammars are rewritten for Perfect Edition (secret societies, service groups, etc.).

## D11 — Bring-your-own books for RAG

Users supply their own rulebooks. Ingest, indexing and retrieval run locally in the
companion. Rules answers must cite book and page. The UI states that retrieved
passages are sent to the model provider when using a cloud model.

## D12 — Private game first, public listing later

The first goal is a working private game. From the start, everything we *ship* must be
human-authored and free of Paranoia IP, so a later Foundry package listing (and its AI
Content Policy) needs no rewrite.

## D13 — Name and hosting

- Project name: **friend-computer**. "Paranoia" appears only descriptively
  ("a toolkit for Paranoia: Perfect Edition"), because it is a trademark.
- Hosting: GitHub `SecareLupus/friend-computer` (not yet created).

## D14 — TypeScript monorepo

## D15 — License: AGPL-3.0-or-later, alternative licensing case by case

Offering other licenses requires holding the copyright in all of the code. Outside
contributions therefore need a contributor agreement granting that right (set up
before accepting the first external PR). Dependencies must be AGPL-compatible
(MIT, BSD, Apache-2.0 are fine).

## D16 — Deployment targets

Foundry on the same machine as the GM app, or on a LAN server. Remote hosts (e.g.
The Forge) are not a goal for now. The GM app always runs on the GM's machine.

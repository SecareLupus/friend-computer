# M1 — Rules and Foundry play

**Status:** Draft, awaiting review.

## Goal

Run a real Perfect Edition session in Foundry with the GM app as the authority (D9):

> Troubleshooters exist with full sheets. A player acts; the GM requests a Stat + Skill
> roll; they negotiate (D17); the player adds gear; the dice are rolled; Moxie flips
> happen in order (D20); the result lands. Combat runs in clearance order with armour
> and wounds. Treason Stars, Moxie, Losing It, death and new clones all work. The GM
> can override any number at any time. Restarting the GM app loses nothing.

Rules source: every row marked **M1** in `docs/rules/inventory.md`.

## Out of scope

Mission generator, briefings and debriefing flow, NPC generator (M2). Standalone GM app
for table play (M4; D24). Cards UI (D19), maps, AI/companion, RAG. Public listing (D12).
NPC stat blocks: the book gives NPCs no stats (p48), so NPCs are names in M1.

## Design points (proposed)

### The GM app gets a local server (D21)
The companion service (D8) needs a server later, so the GM app gets one now instead of
building browser-only storage that would be thrown away.

- A Node process, `packages/gm-server`, serves the GM console UI and an API on
  `127.0.0.1:47321` (the M0 port; uncommon on purpose). The engine runs **in the server**:
  it holds the canonical state and applies every action (D9 authority moves from the
  browser tab to this process).
- **Storage on disk:** an append-only action log (JSON Lines) plus periodic state
  snapshots, one folder per game. Export/import is copying the folder.
- **The browser console is a client** of the server over a WebSocket. The Foundry link
  is unchanged: Foundry ↔ popup by `postMessage` (task 5 spike), popup ↔ server by
  WebSocket.
- **Security:** bound to loopback only. Any website can send requests to localhost, so
  the server checks the `Host` header (blocks DNS rebinding), the `Origin` header, and a
  per-launch token handed to the console. The companion's API keys will live here (D8).
- Dev: one command starts the server and the Vite dev UI.

### Secrets never go into Foundry documents
Foundry sends every world document to every client; ownership only controls the UI.
M0 confirmed it: Player2 could read a Troubleshooter they did not own. So:

- **Public side** (name, clearance, stats, skills, wounds, Moxie, stars, assigned gear)
  is mirrored into the actor document, read-only (D9).
- **Secret side** (society, mutant power, secret objective, treasonous gear, favours)
  is sent only to the owning player's client by `User#query` and kept in memory there.
  It is fetched again when that client reloads. It is never written to the world.
- This is the per-audience projection the adapter contract left open. Core defines it
  (`project(state, viewer)`), so other adapters get it too.

### A roll is a session, not one action
The D17/D20 exchange becomes a state machine in core, `RollSession`:

```
requested → (countered ↔ GM decides) → agreed → declared → rolled → moxie window → resolved
```

- **requested:** GM sets the action, Stat + Skill, DIFF (shown or hidden), secret or not,
  and the target if it's an attack.
- **countered:** player proposes another combination and/or secrecy, with a reason;
  GM accepts or keeps theirs.
- **declared:** player picks equipment; the target's armour and any success modifiers
  are declared (D20).
- **rolled:** dice fixed. Net successes, shortfall, Computer attention.
- **moxie window:** roller first, then the target (if a Troubleshooter), then others.
  Each may flip 1–5 dice (success ↔ failure). On secret rolls, spending is blind (D17).
  The GM closes the window with a button; there is no timer.
- **resolved:** final successes; consequences are the GM's (✋), offered as prompts.

Every step is an action in the log, so the whole exchange replays.

### GM override everywhere
`updateCharacter` replaces a whole Troubleshooter record, with an optional reason, and
is logged like everything else; the GM can set any value. *(Changed from the draft:
Stats come from Skills only at creation and are raised directly by UP after that, so
no stored value is derived and nothing needs pinning. Derived values such as the wound
penalty are computed when used.)*

### Foundry whispers are not private
Found in Phase B testing: Foundry V14 sends whispered ChatMessages to **every** client
and only hides them in the UI; any player can read them from the browser console. So a
restricted event must never become a ChatMessage. Roll steps already follow this: only
open-roll steps go to chat; secret steps reach the roller through their private view.
*Fixed in Phase C: every restricted event (GM-only quick rolls, private notes, power
notes, favours, private accusations) goes to its recipients by `User#query` and shows in
a private feed in the player's panel. The feed lives in memory, so a reload clears it
and offline players miss it.*

### Content data
New package `packages/content`: paraphrased mechanics data (D18) — Skills, service
groups, secret societies, mutant powers, items. JSON with a schema and validation
tests. Effect text drafted by Claude is marked `"draft": "ai"` so it can be rewritten
by a human before any public listing (D18).

## Tasks

### Phase A — foundations

1. **Character model (core).** The Troubleshooter: identity and clone number, clearance,
   4 Stats and 16 Skills, Moxie (cap 8), wound track, Treason Stars, clones remaining,
   XP, buttons, MBD, inventory, and the secret side. Pure functions for derived values.
   GM create/update/delete. Tests for each derived rule. **Done.**
2. **State versioning.** A `version` field on `GameState` plus migrations, so saves
   from earlier builds still load. **Done** (`migrateState`, v1 → v2).
3. **GM server and persistence.** **Done.** `packages/gm-server` (D21): serves the console,
   runs the engine, stores the action log and snapshots on disk; the console and the
   popup bridge talk to it by WebSocket. Host/Origin/token checks with tests. Replaces
   the localStorage store. A test that replaying the log reproduces the saved state, and
   one that a crash mid-write loses at most the last action.
4. **Projection and mirror.** `project(state, viewer)` in core. Foundry: GM client
   writes the public projection into actor documents; private projection to owners
   by query. Mirror rebuilt on connect (D9). Test that no secret field reaches a
   document. **Done** (`projectPublic`, `projectForPlayer`, `projectMirror`).
5. **Content package.** Schema, validation, and the data for Skills, service groups,
   secret societies and mutant powers. Items follow in task 10.

### Phase B — the play loop

6. **Roll session (core).** The state machine above, with the house rules in D17/D20
   and the Computer die, attention range and situational penalties from the inventory.
   Tests for every transition, both secret and open, and for the Moxie order. **Done.**
   As built, "declared" and "rolled" are one step: declaring gear rolls the dice.
   Secret rolls add `awaitingOutcome`, where the GM tells the player what they believe
   happened before the blind Moxie window opens.
7. **Roll UI.**
   - *GM app:* request form (action, Stat + Skill, DIFF, secret, target), the
     counter-proposal with an "accept" nudge (D17), the Moxie window with a
     close button, and the result with shortfall and attention prompts.
   - *Foundry:* the player gets a prompt to accept or counter; picks gear; sees the
     roll (or "the GM rolled for you"); gets a Moxie prompt in turn.
   **Done.** The player side is a "your rolls" panel that opens itself when a roll needs
   that player. Chat gets only open-roll dice, results and cancellations.
8. **Character sheet (Foundry).** Public side from the mirror; private panel from the
   query; nothing editable (edits are requests to the GM app). **Done.**

### Phase C — consequences

9. **Wounds and Moxie economy.** Damage from net successes vs DIFF, escalation,
   generic wounds, worst-wound penalty (D20), healing. Moxie awards and losses,
   Losing It (GM picks a button; ends on death or 1 Moxie, D20).
10. **Equipment.** Item data (weapons, armour, medkits, drugs…). Equipment Level in rolls,
    armour Levels and type limits, success/Treason effects shown for the GM to apply,
    item clearance and legality.
11. **Combat.** Initiative by clearance, simultaneous same-clearance, table order
    rotating each round, bumps (−1 NODE per step, outbidding), Computer acts first
    after a symbol, attacks on Troubleshooters and NPCs. A GM app combat tracker.
12. **Treason.** Stars and flag escalation, accusations (player-initiated; evidence;
    backfire), corrections with their mechanical effects, Most Wanted.
13. **Death and clones.** Death, new clone (4 Moxie, wounds and flags cleared, clone
    number +1, clones remaining −1), what carries over, dead-dead.
14. **Mutant powers and favours.** Secret note to the GM (power, target, 1–5 Moxie)
    plus a cover action rolled through the roll session; favour requests, priced and
    approved by the GM. Both are player → GM-only actions (D5, D6).

**Phase C done.** As built:
- *Core:* `wounds.ts` (escalation, generic wounds, damage by margin, healing, armour by
  attack type), `combat.ts` (initiative groups, rotation, bumps, throttling,
  Computer-first), `consequences.ts` (Moxie, Losing It, XP, stars, corrections, clones,
  accusations, powers, favours). A roll carries an effect (`attack` or `heal`), applied
  when the GM closes it; armour is worked out from the target's gear unless the GM sets
  it. State v3.
- *Content:* 58 catalogue items (pp. 38–42); attack types are `laser-<colour>`,
  `physical` and `energy`. Effect text is shown on the roll card for the GM to apply.
- *GM console:* combat tracker, consequence controls per character (with Losing It and
  new-clone prompts), a requests queue (accusations, powers, favours), catalogue picker,
  illegal-gear flag.
- *Foundry panel:* initiative with a bump control, accuse, power note, favour request
  and payment, private feed.
- *Rulings:* healing never removes Dead; throttling survives a new clone; bumps lock once
  that character's roll starts; a failed attack's wound on the attacker is a GM button
  (p33, severity ✋); gear Level allows up to 20 for the Lvl 18 Tacnuke (p42).
- *Verified live* (GM + two players): combat with an NPC, a bump, an attack with armour
  worked out from the target's reflec, round rotation, death and clone #2, a public
  accusation upheld, a private report, a power note and its cover roll, a priced favour,
  and no secret in any Foundry document on either player's client.

### Phase D — creation and playtest

15. **Character creation.** GM can enter a Troubleshooter by hand (needed earlier for
    testing; arrives with task 1). Guided creation: picks, the clockwise Skill draft
    and the non-competitive option, Stat derivation, modifiers, starting state.
16. **Automated play-through.** A scripted session against a real local Foundry
    (Playwright, GM + two players, as in the M0 link spike): creation, open and secret
    negotiated rolls, a combat, a death and new clone, a treason accusation, a GM app
    restart mid-session. Runs locally with `npm run e2e`; not in CI, because the
    Foundry server is licensed and can't be downloaded there.

**Phase D done.** As built:
- *Guided creation* (`core/creation.ts`): the GM starts it with the connected players in
  clockwise order and the tables from the content package (core holds no book data);
  players fill in name, service group, secret society, mutant power and buttons from
  their Foundry panel. Skill draft per p20, with the start seat moving clockwise each
  round and the p21 rule for an already-rated Skill (next open Skill down the list,
  Violence wraps to Brains); or the non-competitive option. The GM can act for any seat
  and finishes, which derives Stats (before modifiers), applies group and society
  modifiers capped at ±5, and gives 8 Moxie, 200 XP and the p21 gear. Society and power
  stay secret during creation too. Draft picks are public chat cards.
- *Service group* is now a public character field (p20); it was missing.
- *Play-through:* `e2e/play-through.mjs`, `npm run e2e`. Starts its own GM server with a
  throwaway game; GM + two players; creation, open and secret rolls, a blind spend, a GM
  server SIGKILL mid-roll, player and console reloads, combat with armour, death and
  clone, an accusation; secrets checked against every Foundry document on the other
  player's client. Passed three runs in a row.
- *Found by it:* live updates replaced the player panel while someone was typing, losing
  focus (and, in a race, their input). The panel now keeps values, focus and the caret
  across re-renders.

Unit tests come with every task; the core rules aim for full branch coverage.

## Exit criteria

- [x] Every M1 inventory row is implemented, or marked ✋ with GM prompts, or
      explicitly deferred with a reason.
- [x] A full negotiated roll, open and secret, works end to end in Foundry.
- [x] A combat with at least two Troubleshooters and armour resolves correctly.
- [x] A Troubleshooter can die and come back as the next clone.
- [x] No secret field appears in any Foundry document (test plus manual check).
- [x] Restarting the GM server, reloading the console, or reloading any Foundry client
      loses nothing. *(The play-through crashes the server mid-roll and reloads the
      console and a player.)*
- [x] The GM server rejects requests with a wrong Host, Origin or token.
- [x] `npm test` and the local `npm run e2e` play-through pass.

## Open questions

None open.

Resolved: local server now (D21), the GM closes the Moxie window, guided creation stays
in M1, testing is unit tests plus a local automated play-through. Private deliveries
use `User#query` (the V14 server forwards it only to the recipient's own sockets,
checked in `dist/components/activity.mjs`); hiding secrets from players who inspect
their own client's memory is out of scope until after release.

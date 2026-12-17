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

- The GM implicitly receives every event; `gm` means "GM only".
- `actor-only` is resolved by core to the issuing player (or `gm` if the GM issued it).
- `excludeGm` (player-issued actions only) hides an event from the GM. **Placeholder:**
  modelled in core, not wired into any adapter or UI.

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
- As built (M2 Phase C): the importer reads the generator's data as JSON and never runs
  it; its AI-written choices are recognised by a hash of their text, so none of that text
  is in this repository.

## D11 — Bring-your-own books for RAG

Users supply their own rulebooks. Ingest, indexing and retrieval run locally in the
companion. Rules answers must cite book and page. The UI states that retrieved
passages are sent to the model provider when using a cloud model.

## D12 — Private game first, public listing later

The first goal is a working private game. From the start, everything we *ship* must be
human-authored and must stay within what D18 allows from the book, so a later Foundry
package listing (and its AI Content Policy) needs no rewrite.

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

## D17 — House rules for rolling (override the book where they differ)

**Negotiated NODE.** A roll is a short exchange, not a single action:

1. The GM requests a Stat + Skill combination for the declared action.
2. The player accepts it, or proposes a different combination with a justification.
3. The GM accepts or rejects the proposal. The UI should nudge the GM to accept good
   justifications, but never forces it.
4. With the combination settled, the player adds equipment and other bonuses.
5. The dice are rolled.

**The GM rolls only for secret outcomes.** The book says GMs never roll. Our rule:
if the player would not know for certain whether their action succeeded, the GM rolls
in secret (audience `gm`) and then tells the player only what their character would
know. That narration goes through the approval gate like any other GM output.

- **Secrecy is part of the request.** The GM marks a roll secret when requesting the
  Stat + Skill. Like the combination, it is debatable: the player may argue it should
  not be secret (or should).
- **Negotiation always happens**, even for secret rolls. The GM need not explain why
  the roll is asked for (e.g. Mechanics + Athletics for an unseen deadfall trap). If the
  player argues for a different combination, the GM may accept it and, at their
  judgement, raise the Difficulty if it fits the hidden situation worse.
- **The player always adds equipment and bonuses** before a secret roll.
- **The player knows a secret roll happened**, but not its dice, Difficulty or margin.
- **Moxie on secret rolls is blind.** After the GM tells the player whether they
  succeeded or failed (as their character perceives it), the player may spend Moxie
  without seeing the dice or the margin.
- **Computer attention on secret rolls** is told to players only if and as their
  characters would notice, at GM judgement (including how intense the attention is).

## D18 — What book material may be in the repo

- **Allowed, paraphrased:** game mechanics. That includes item names, Levels,
  clearances and effects; service group and secret society names and modifiers;
  mutant power names and how they work; rule numbers and tables.
- **Not allowed:** the book's descriptive or flavour text, copied or closely
  paraphrased; art; layout.
- Generator *content* (mission tables, NPC lists, the Super Mission Generator's
  entries) stays user-supplied per D10.
- **Public listing caveat (D12):** Foundry's AI Content Policy requires prepared text
  to be human-authored. Numbers, names and modifiers are data and are fine. Effect
  *text* paraphrased by an AI is not: before a public listing, it must be written or
  rewritten by a human. Mark AI-drafted text fields so they can be found.

## D19 — Cards are a UI, not a mechanic

Actions and inventory may be shown as cards in the UI. Perfect Edition has no card
mechanics (pp. 134–135), so cards are a presentation of engine state; they add no rules.

## D20 — Rulings on gaps in the book

- **Moxie cap:** never above 8, from any source.
- **Wounds:** penalties do not stack; only the worst checked wound applies.
- **Roll order (house rule; the book applies armour after the roll, p. 135):**
  1. Before the roll, declare together: equipment Level (adds dice) and the
     defender's armour (removes successes).
  2. Then declare success modifiers (+/− successes).
  3. Roll. Net successes = dice result + modifiers − armour, floor 0, known at once.
  4. Moxie flips last. The roller spends first; when a roll targets another player
     character, the attacker spends before the defender; other players follow.
- **Losing It** ends on death, or when the GM grants 1 Moxie (e.g. for doing something
  cool while Losing It).
- **Clones:** track both the clone **number** (identity; +1 per death; part of the name)
  and clones **remaining** (a pool that can be increased or depleted). Gaining a clone
  adds to the pool. This replaces the book's "lower the clone number" mechanism.
- **Situational penalties (house rule):** the GM may add NODE penalties on any roll, not only in
  combat (the book lists them under combat, p. 137).
- **Troubleshooter of the Weekcycle:** the book gives two vote procedures (pp. 13, 26).
  The GM breaks ties, and may give the award to all tied Troubleshooters.
- **Blind Moxie spends:** everything committed is spent, even past the dice there are to
  flip. Underspend and the roll still fails; overspend and the Moxie is wasted. This
  keeps a blind spend blind.
- **Service group erratum (p22):** the table gives −1 Operate to both CPU and R&D and
  −1 Bureaucracy to no one; every other Skill appears exactly once. R&D's Operate is
  taken as a misprint for Bureaucracy (CPU *is* the bureaucracy). No published errata
  found.
- **Levitation** is selectable at creation; its absence from the p23 table is treated
  as an oversight. Every supported mutant power is selectable at creation.
- **Healing never removes Dead.** Medkits and the heal effect erase Maimed, Injured and
  Hurt only; Dead takes a new clone or GM fiat.
- **Throttling survives a new clone.** p35 resets only Moxie, wounds and flags.
- **Bumps lock at the roll.** A bump can change until that character's roll is rolled.
- **Medkit vs p34:** the item entry (p40: heal 1 plus 1 per extra success) is used over
  the general rule (p34: the most severe wound).
- **Skinnerstick:** the item entry (p42: Moxie loss instead of wounds) is used over the
  p34 example (a wound plus Moxie loss).
- **Tacnuke Grenade:** kept at the printed Lvl 18 (p42). Both its effects kill everyone
  nearby, so its Level never changes the outcome.
- **Private messages** go only to players online at the time; they are not queued.
- **Debriefing (M2):** only secret objectives a Troubleshooter actually received are
  scored; the GM may leave any unscored. Public assignments (duty, orders) carry no book
  reward; the GM uses the usual Moxie and XP awards for them.
- **Failed secret objective, "shot" (p13 −1 clone):** handled as a death and a new clone
  (identity +1, pool −1, Moxie 4, wounds and flags cleared, p35); with no clones left the
  Troubleshooter is dead-dead.
- **Weekcycle votes** reach only the GM (bribery stays possible; players may announce
  their own). The award's winners default to everyone tied for the lead.
- **Upgrade Points** are always earned (the one-shot score, p26) but spent only when the
  GM turns upgrades on, during debriefing after it is finished.
- **Without the XP meta option**, XP returns to 200 at the next mission (limited carry-over,
  D22).
- **NPCs** have no stats (p48); in combat they need only a clearance for initiative.

## D21 — The GM app runs on a local server

The companion service (D8) needs a server, so the GM app gets one from M1 rather than
building browser-only storage that would later be replaced.

- A Node process on `127.0.0.1` serves the GM console and runs the engine. It is the
  single authority of D9; the console in the browser is a client of it.
- Game state is stored on disk: an append-only action log plus snapshots.
- The Foundry link stays browser-side (popup + `postMessage`, see
  `docs/spikes/gm-app-link.md`); the popup relays to the server.
- Loopback only, with `Host`, `Origin` and per-launch token checks, because any
  website can send requests to localhost.

## D22 — Missions are rogue-lite runs; sectors are rooms and hallways

- **Default play is a zero-prep one-shot.** A game is one run (Alert → Debriefing).
  Keeping characters and state between missions is opt-in (a campaign), and the book's
  carry-over rules (XP, Upgrade Points, Weekcycle extras) are an optional meta-layer.
- **Clones:** a fresh six each mission (p110 optional rule), which the GM can change.
- **Troubleshooters come three ways,** all supported: random, designed by players
  (guided creation), or pre-generated by the GM (a roster). The same generator makes NPCs.
- **Maps are part of M2.** Layouts follow Nethack's rooms-and-hallways model, scaled for
  Alpha Complex: the average hallway lets two parties pass; narrow ones exist on purpose;
  busy hallways and concourses reach group-in-formation width. Air ducts and secret
  doors, passages and rooms are included, GM-only until revealed.
- **Sectors are self-sufficient** (p64): room types are tiered Must, Should, Might,
  Rarely. Higher-clearance housing is rare where Reds are sent; higher-clearance sectors
  are a preset.
- **Two map extents:** rogue-lite floors (subsector maps) by default; full-scale sectors
  sized for their population, generated in chunks, as an option. Full scale is for
  mapping, not worldbuilding.
- Our own generator on the seeded game RNG (not rot.js), so maps replay from the log.

## D23 — Random events

- The book has no random event table (p108: keep things moving; p114: punish boredom),
  so events and their lists are ours (D18), AI draft until rewritten.
- Events fit where the team is: hallway kind, ducts, room type, or anywhere. About half
  of "somewhere on this floor" events are hallway events (D22).
- **Triggering:** on demand, and pre-stocked on floors (about one per three hallways and
  one per four rooms), shown only on the GM's map. Re-rolling a floor keeps events in
  locked rooms.
- **Kind mix:** ambient 30%, obstacle 25%, threat 15%, opportunity 15%, The Computer 15%;
  the GM can filter kinds.
- **Who sees what:** nothing until the GM runs an event; then only its players' line,
  publicly or to one Troubleshooter's owner (private feed, never chat).
- **Objectives:** while "found in play" objectives are pending, a random event is a
  delivery event with a chance the GM sets (default 33%), within the GM's kind filter.
  "Deliver via an event" forces one. Running a delivery event delivers the objective.
  Stocked events never deliver.
- Events belong to a mission: the next mission clears them (the pack and settings stay).

## D24 — GM assist: engine initiative runs opposite to GM confidence

- The engine helps as much or as little as the GM wants, **per area**: Team, Sector,
  Mission, Pacing, People, Rulings. Levels are Lead, Help and Quiet. Auto reads each
  area's level from what the GM has built there; pins override it.
- **The GM decides.** Players react to the world the GM describes; they never vote on or
  decide rulings. Suggestions only lighten the GM's load (a roguelike dungeon dive).
- **The GM is omniscient** for now: the engine hides nothing from the GM. "Going in
  blind" means no prep, not less information.
- **Blank by default:** fixed tables (events, consequences, rewards, items) always ship.
  Variable content (maps, characters, NPCs, item distribution, the mission, where events
  sit) starts blank. The GM builds it, or asks for a suggestion for the thing being
  built. What fills itself in follows the area level.
- The GM's feed keeps **obligations** (prepared things used at a named GM action unless
  edited; doing nothing means acceptance) separate from **state reports** (facts; the
  most important always on the topline, the rest reachable).
- Contextual prompts (The Computer's die, heat, decanting, lulls, beats) are **triggers
  that draw filtered events** (topics, random-eligibility, room features), extending D23.
- Building by hand never needs a pack: Suggest borrows from the loaded pack only when
  asked. Grid-editor problems are warnings, never refusals.
- Prepared items that post to players stay queued until moot (each trigger defines when);
  nothing posts without a GM action.
- Sectors can be built from a room list or in a grid editor; any floor, generated or not,
  can be grid-edited.
- The standalone app for in-person play moves to M4. A Foundry GM sidebar is on the todo
  list.

## D25 — In-person play (M4 inputs) and the Foundry GM feed first

Rulings so far, ahead of the M4 plan:
- **Paper first, phones optional.** A table must be able to play fully with paper and
  pencil: the GM runs the console and players need nothing. Players who want to can open
  a phone view with their sheet, their private secrets and roll prompts.
- **Physical dice.** At the table players roll real dice. The GM, or the player's phone,
  enters the results; the engine does not roll for them.
- **Sequencing.** M3.5 (running play from Foundry) comes before M4. Foundry should be as
  close to standalone-useful as it can be for play, without moving the engine into it:
  play happens in Foundry, preparation stays in the console.

## D26 — More tables, and maps without art (M3.6)

- **Favour menus.** Every service group and secret society has a menu of typical favours,
  from 1 to 5 Moxie. The menus are our own writing (D18), not the book's lists. A favour
  picked from a menu tells the GM its usual price and pre-fills it. The GM still names the
  price, and may change or refuse any favour (p84). Typed requests work as before.
- **Bots are NPCs without stats** (p48). They draw from their own quirks, looks, plans and
  quotes. A bot Somebody also gets three past lives (p67: every bot brain was in at least
  three bots) and an asimov state (intact, slipping, or gone frankenstein). A bot's
  "clearance" is that of the area it serves, and is used only for combat initiative.
- **Alpha Complex details** are GM-only tables of setting colour (vidshows, songs,
  snacks, products, shops, sports, clubs, parades, celebrities, slogans, rumours, where
  traitors go). They are our own writing, with none of the book's names. They are drawn
  from the game RNG and kept like the oracle (state v11).
- **Foundry may import content.** Content is data, not rules, so D9 holds. Foundry uses
  it for favour menus and detail tables.
- **No tile art for now** (Desmond). Maps are shapes, colours and patterns.
  - **Colours:** a room is filled with a dark tone of its clearance's colour and outlined
    in the colour itself.
  - **Patterns:** the service group that runs a room adds a pattern. Rooms no group runs
    are plain.
  - **Tokens:** Troubleshooter tokens are badges in their clearance colour, and change
    colour on promotion.
  - **One definition:** core defines the palette and the shapes. The console draws them
    inline, and Foundry ships them as generated SVG files (`npm run assets:foundry`), which
    a test keeps in step. Tile sets may come later.

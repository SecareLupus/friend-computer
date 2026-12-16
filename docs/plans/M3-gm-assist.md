# M3 — GM assist: as much or as little help as the GM wants

Status: **built** (Phases A–F, on branch `m3-gm-assist`). Nothing here is built yet.

## Goal

One GM writes everything by hand; another sits down with nothing prepared and only
judges what is coolest or funniest. Both run a one-shot rogue-lite mission in Foundry with
the same tools. The engine's initiative runs opposite to the GM's confidence:

| The GM… | The engine… |
|---|---|
| has no plan | **leads**: prepares what comes next and proposes it, unprompted |
| has a plan they are still working out | **helps**: suggests things about what they are working on now |
| is carrying out a solid plan | **stays quiet**: answers only when asked |

"Blind" describes the pre-game setup, not what the GM may know. **The GM is omniscient**
(D24): the engine never hides anything from the GM.

The GM decides; players react to the world the GM describes. The engine lightens the
GM's load, so a mission plays more like a roguelike dungeon dive. Players never vote on
or decide rulings.

Book grounding. The GM's judgement calls are where an unprepared GM needs help:
- the GM picks the Difficulty, by "what makes sense" or "what makes them fail
  spectacularly" (p27);
- the GM never rolls (p28);
- the GM decides The Computer's "lesson or correction" when its die comes up (p28);
- one consequence per missing success, of the GM's choosing (p28);
- item Success/Treason effects are the GM's to modify or ignore (p29);
- keep things moving (p108); punish boredom (p114).

## Out of scope

- In-person play without Foundry: the standalone app moves to **M4**.
- Hiding information from the GM (revisit later).
- Player votes or polls on rulings: never.
- LLM-written suggestions. Everything here is tables and rules; an LLM could later fill
  the same slots.

**Later (todo):** a GM-only sidebar in Foundry showing the same feed as the console.

## Design points

### 1. Assist levels, per area
- **Areas:**
  - *Team*: Troubleshooters.
  - *Sector*: maps.
  - *Mission*: the briefing and objectives.
  - *Pacing*: events, beats and time.
  - *People*: NPCs.
  - *Rulings*: Difficulty, consequences, The Computer.
- **Levels:**
  - **Lead:** the engine prepares content ahead and puts it in the feed.
  - **Help:** suggestions appear next to whatever the GM is building.
  - **Quiet:** nothing appears unasked; every area keeps a "Suggest" button.
- **Auto (the default):** the engine reads the level from the area's state.
  - An empty area leads.
  - Once the GM has built, generated, edited or locked things there, it helps.
  - It goes quiet on "I've got this", or when everything in it is hand-made or locked.
- **Pins:** the GM can pin any area to a level, and pins are saved with the game.
- The derivation is a pure function in core: `assistLevels(state)`.

### 2. Blank by default, tables always present
- **Fixed tables ship with the game every time:** events, consequences, rewards, Computer
  corrections, items, names, rooms, NPC traits.
- **Variable content starts blank:** maps, characters, NPCs, item distribution, the
  mission, and where events sit on the map. The GM builds it, or asks for a suggestion
  for the thing they are building right now: this NPC, this room, this floor, this
  objective.
- **What fills itself in follows the area level:**
  - At Lead, the engine fills blanks ahead of need and lists them in the feed.
  - At Help, it offers to fill them.
  - At Quiet, it waits to be asked.
- For example, stocking floors with events (now always on) follows the Pacing level.

### 3. The feed: obligations, ideas and state reports
The console's top panel has three separate lanes:

- **Obligations:** prepared things that will be used at a known point unless the GM
  edits them first. Doing nothing means acceptance. Every obligation names its point.
  The point is always a GM action, so nothing happens without the GM.
  - "Floor 3 (the team's next stop) is ready; confirm or edit it" is used as-is when the
    team moves there.
  - "Beat 4 (the complication's reveal) has an event and an NPC prepared" is made ready
    as-is when the GM advances to that beat: its event becomes the drawn card, ready to
    run, and its NPC joins the list.
  - "The Computer's attention: a correction is prepared for the Food vats" is shown to
    the GM when the roll resolves, and is used if the GM runs it. Obligations to run
    something lapse if ignored, because only the GM posts to players.
  - "Debriefing: the scores below are proposed" is used as-is when the GM finishes.
- **Ideas** (Lead only; at Help they appear inside the relevant panel): proactive
  prompts, each with a one-click action plus Dismiss and Snooze.
  - Quick start, which fills every blank needed to play.
  - A lull with no event for 10 minutes.
  - An objective found in play that has waited 20 minutes.
  - A player with no spotlight for 15 minutes.
  - The session clock.
- **State reports:** facts, never actions.
  - The most important few are always shown on the **topline**. Examples: a
    Troubleshooter on their last clone; Troubleshooters above 3 flags; beat time over
    target; open requests waiting for the GM.
  - **All reports** lists the rest, by area: team condition (wounds, clones, Moxie,
    flags, XP), objectives per Troubleshooter (delivered or waiting), events run, NPCs
    met, time per beat, and what players have seen.
  - Each report has an importance; the topline shows those above a threshold, at most
    five.
- **Time** is wall-clock time kept by the console, not engine state, so replays stay
  pure. Anything random is drawn by an engine action when something is prepared.

### 4. Events become the trigger system
Many of the GM's prompts are "something happens because of X". So X becomes a **trigger**
that draws a filtered event from the same tables (extends D23):

- **Topics:** every event gets topics. A trigger draws among events with its topic that
  fit the place.

  | Trigger | Topic |
  |---|---|
  | The Computer's die | `computer_attention` (p28) |
  | A Troubleshooter at 4 or more flags | `intsec_heat` |
  | A delivery | `delivery`, replacing today's flag |
  | A clone is decanted | `decant` |
  | A combat ends | `aftermath` |
  | A lull | `lull` |
  | A spotlight | `spotlight` |
  | A beat | `beat_reveal`, `beat_climax`, … |
- **Random:** whether an event can turn up in an ordinary random draw. Topic-only events
  (most `computer_attention` ones, for example) appear only through their trigger.
- **Room features:** room types gain features (`vats`, `machinery`, `water`, `cameras`,
  `crowd`, `bots`, `records`, …), and events can require one. A vat explosion then fits
  any room with vats, not a hand-kept list of room ids. Place rules stay as now
  (hallway kinds, ducts, room types), with features added.
- **What a trigger produces depends on the area level:**
  - At Lead, the trigger's event becomes an obligation or idea in the feed.
  - At Help, it appears inline (the Computer's correction shows on the roll).
  - At Quiet, nothing, though the "Suggest" button draws one.
- Existing packs migrate: `delivery: true` becomes topic `delivery`, not random.

### 5. Rulings
- **Difficulty:** the request form shows the book's ladder (p27) with one-line
  guidance. "Suggest" picks one in plain view, and the GM can change it.
- **Consequences:** on a failed roll, the number of missing successes (p28) is shown
  beside a **table of options**: wounds, flags, XP fines, lost Moxie, broken or
  confiscated gear, a correction, a mutation surge. The GM picks; each applies through
  the existing actions. At Lead or Help the engine marks a suggested set, and the GM
  still chooses.
- **The Computer's attention:** a `computer_attention` event (section 4).
- **Oracle:** for open questions ("Is the door locked?"), the GM sets a likelihood and
  gets Yes or No, with an occasional "and…" or "but…". It is a GM tool and is never
  posted to players.

### 6. Beats
- A mission carries a **beat outline**:
  - Alert, Briefing, Outfitting;
  - two to four legs towards the objective's places;
  - the complication's reveal;
  - the climax;
  - Debriefing.

  Each beat has a place, optional prepared content (events, NPCs) and a target time,
  sized to the session (default 3 hours).
- The generator proposes beats from the mission. The GM can write, edit, lock or reorder
  them, or leave them blank.
- "Advance beat" is the GM's action, and the point at which the beat's prepared content
  is used.
- Beats drive the feed:
  - the next beat's content is an obligation;
  - ideas fit the current beat;
  - beat time feeds the reports.

### 7. Building by hand
- **Mission:** start blank, or add, remove and reorder sections, objectives (recipient,
  public or secret, at the briefing or found in play, with a bait note) and beats.
  Generated and hand-written parts mix freely. "Suggest" is available on any slot.
- **Events:** write an event and place it in a room or hallway (map marker), or keep it
  unplaced to run whenever.
- **NPCs:** a blank NPC form, with "Suggest" per field (today's re-roll).
- **Sectors, two editors:**
  - The **room-list editor** sets which rooms a subsector has (add, remove, rename,
    change type or clearance, set links), and the generator lays them out. Locked rooms
    stay put.
  - The **grid editor** gives exact shapes and layout. On the console's map you can:
    - draw, move and resize rooms;
    - paint hallway cells and set their kind;
    - place and set doors (open, door, locked, secret, with clearance);
    - draw ducts and vents;
    - mark secrets.

    **Any floor, generated or hand-made, can be edited here.** The editor checks the
    floor (unreachable rooms, doors not on a wall, overlaps) and warns without blocking.
- **Your own maps:** "Don't manage Foundry scenes", for GMs who draw maps in Foundry.

## Phases

### Phase A — assist levels, blank by default, the feed
1. Core: assist settings (`setAssist`), `assistLevels(state)`, importance of reports.
   Blank-by-default: auto-stocking and other auto-fills follow the area level.
2. Console: the area dial; the feed's three lanes; a report registry with topline and
   "All reports"; ideas with Dismiss and Snooze; Quick start; the first obligation (the
   team's next floor, pre-generated, confirm or edit, used when the team moves).

**Phase A done.** As built:
- `core/assist.ts`: areas, levels, `assistLevels` and `autoLevel`. Auto reads
  **touched**: the GM touches an area by building in it by hand. That means creating or
  editing a character, locking a room, editing a mission slot, editing an event, or
  editing an NPC. Generating on request (random Troubleshooters, Generate a sector,
  Quick start) doesn't count, so the engine keeps leading for an unprepared GM. A mission
  whose slots are all locked is Quiet; "I've got this" and pins work as planned. Players
  can't change levels. State v8.
- **Blank by default:** event stocking follows the Pacing level, replacing the old
  always-on setting.
- **First obligation:** at Sector Lead, the team's next stops (linked subsectors, or
  neighbouring blocks at full scale) are generated ahead. Each one is listed until the GM
  clicks "Looks good" or the team gets there, with a preview and "Re-roll it". At Help,
  "prepareFloors" does the same on request.
- **Console feed** (`feed.ts`, `clock.ts`): a "Next up" panel with the assist dial (levels,
  pins, "I've got this", times) and three lanes:
  - *Obligations.*
  - *Ideas:* Quick start, phase steps, lull, waiting objective, spotlight, climax and
    debriefing by the session clock, and the mission's patron or target as a Somebody.
    Each has Snooze (10 minutes) and Dismiss.
  - *State:* a topline of at most 5 reports with importance of 50 or more, and "All
    reports" by area.

  Ideas for an area at Help appear at the top of that area's panel instead. The console
  clock redraws every 30 seconds; events seen on connecting count as "now".
- **Quick start** makes Troubleshooters for the connected players (or 4 GM-controlled),
  a sector and a mission, and stops before issuing; "Start the briefing" and "Issue the
  mission" follow as ideas.
- `drawEvent` gained `characterId` (an event about that Troubleshooter, used by
  spotlight).
- **Play-through:** the next floor shows as an obligation and "Looks good" clears it;
  pinning Sector to Quiet works; every report is reachable.

### Phase B — triggers and rulings
3. Event format v2: topics, `random`, required room features; room types gain features;
   migrate D23 packs. Triggers for Computer attention, heat, decant, aftermath, lull,
   spotlight and delivery.
4. Rulings: Difficulty ladder and "Suggest"; the consequence table with marked
   suggestions; the oracle. Content: consequence and correction tables, and
   `computer_attention` events.

**Phase B done.** As built:
- **Event format v2:** each event now carries three new properties. The old
  `delivery: true` still works and means topic `delivery`.
  - `topics`: what triggers can draw it.
  - `random`: whether it can turn up in an ordinary draw. By default yes without topics,
    no with.
  - `features`: room features it needs. Room types gain features (vats, machinery,
    water, cameras, crowd, bots, records, clones), so a feature event fits any room that
    has them.
- **Topic draws:** a topic draw takes events with that topic that fit the place, then
  anywhere ones, then any. `drawEvent` gained `topic`.
- **Triggers** (engine, after every action):
  - The Computer's die on a roll queues `computer_attention`.
  - A Troubleshooter reaching 4 or more flags queues `intsec_heat`.
  - A new clone queues `decant`.
  - `endCombat` queues `aftermath`.

  A trigger fires only while its area (Rulings for the Computer, Pacing for the rest) is
  at Lead or Help, never twice for the same trigger and Troubleshooter, with at most 20
  queued. Queued events stay until they are run, discarded or moot, as resolved above.
  They can be re-rolled within their topic.
- **Where queued events show:** at Lead, in the feed's Obligations with their moot point;
  at Help, at the top of their panel (rolls or events).
- **At Quiet,** a roll with the Computer's die shows "Suggest The Computer's correction".
- **Running private events:** a private event about a GM-controlled Troubleshooter runs
  without posting anything; it used to refuse.
- **Rulings:**
  - **Difficulty:** the book's ladder (p27) beside the Difficulty field, plus "Suggest",
    which gives about even odds for the chosen Troubleshooter's Stat + Skill. That's
    roughly a third of the dice, as a plain number the GM can change (no hidden picks,
    D24).
  - **Consequences:** each failed roll seen shows the 13-row table and the number of
    missing successes. Rows with an effect apply in one click (wound, flag, XP fine, Moxie,
    warning, prescription); the rest are to narrate. At Lead or Help a suggested set, as
    many rows as missing successes, is starred; it is deterministic per roll.
  - **Oracle:** likelihood (almost certain 90% … remote 10%) and d100, giving Yes or No,
    with "and…" in the outer fifth of each side and "but…" in the inner tenth. GM-only,
    last 20 kept. State v9.
- **Content (AI draft):**
  - 8 feature events.
  - 6 `computer_attention`, 3 `intsec_heat`, 3 `decant` and 3 `aftermath` events.
  - The 6 deliveries moved to topics.
  - The consequence table.
- **Stress:** 6,000 draws, 0 errors. Topic events never turned up in random draws. The
  kind mix came out 30/25/15/16/14 and hallway share 49%.
- **Play-through:**
  - The GM-controlled Troubleshooter reaches Most Wanted and an IntSec event is queued.
  - A hopeless roll: "Suggest" gives DIFF 1 for that NODE; the Computer's die queues a
    correction; the consequence table appears and an XP fine applies; running the
    correction posts to players.
  - The oracle answers the GM only.

### Phase C — beats
5. Beat outline: generation from the mission, editing, prepared content, "Advance beat",
   session clock. The feed follows beats (next beat = obligation).

**Phase C done.** As built:
- `core/beats.ts`: beat kinds, `planBeats`, `prepareBeat`, `prepareAhead`, and the actions.
  - **Places** come from the places the mission's text actually named (the memoised
    `place_` inputs), in order: up to 3 legs, or 2 unplaced legs if none. The reveal's
    notes are the mission's Complication and the climax's are its objective.
  - **Target times** are weighted (alert 2, briefing 8, outfitting 8, leg 14, reveal 10,
    climax 18, debriefing 12) across the session length, rounded to 5 minutes.
  - **Prepared events:** legs draw an ordinary event in a room of their place type if
    it's on the team's floor, else on the floor. Reveal and climax draw `beat_reveal` and
    `beat_climax` events.
- **When beats appear:** at Pacing Lead, a new mission comes with its beats, and the beat
  after the current one is prepared ahead. At Help, "Outline beats" is an idea and
  "Prepare an event" is a button. Editing, adding, removing or moving a beat touches
  Pacing; all beats locked makes it Quiet. Re-outlining keeps locked beats.
- **Advance:** the next beat's prepared event becomes the drawn card (made ready, not
  posted), and the run phase follows the beat with the usual public phase card.
- **Console:**
  - A Beats panel: edit title, minutes, place and notes; lock, reorder, remove, add; a
    prepared event per upcoming leg, reveal or climax (Re-roll, Clear); Advance.
  - In the feed:
    - The next beat's prepared event is an **obligation** (Advance now, Re-roll, Clear).
    - With beats, "Advance to …" replaces the phase steps and the session-clock ideas.
      It's always offered, so following the feed alone follows the beats.
    - A lull draws in the current beat's place.
    - The beat's timing is a report, reaching the topline once over target.
- **Content (AI draft):** 4 `beat_reveal` and 4 `beat_climax` events.
- **Play-through:** the mission arrives with 9 beats. Advancing to Leg 1 posts the phase
  cards and makes its prepared event ready, and the next leg's preparation shows as an
  obligation. Two earlier event steps now wait for a fresh draw, because a beat may have
  made one ready already.

### Phase D — building by hand
6. Blank or hand-edited missions; hand-written events and NPCs; the room-list editor; the
   scene opt-out.

**Phase D done.** As built:
- **Missions:**
  - "Start a blank mission" (`newMission`) makes a mission with only its name. It draws the
    patron, target and sector names a generated mission would have, so Suggest can use them
    later.
  - `addMissionSlot` adds a section (players or GM only) or an objective. An objective
    has: team or one Troubleshooter; public or secret; at the briefing or found in play;
    and an optional bait note, which needs one Troubleshooter and "found in play".
    Briefing-time objectives can't be added after issue.
  - `removeMissionSlot` takes the objective's bait note with it. `moveMissionSlot`
    reorders. `editMissionSlot` gained title, visibility and delivery.
  - **Suggest** on a hand-written slot borrows a template from the loaded pack: a
    section with the same title, then one sharing a word ("objective", "goal", "task" and
    "orders" count as "briefing"), then any section for the same audience except the name.
    Objectives use a spec of the same visibility and scope. The console loads the
    standard pack first if none is loaded. Re-rolls now need only the loaded pack to
    contain the slot's rules, not the pack the mission came from.
- **Events:** "Write an event by hand" (`writeEvent`): title, kind, GM text, players'
  line, everyone or one player.
  - Placed in a room or hallway on the team's floor, it is stocked there with a map
    marker. Unplaced, it waits in "Your unplaced events" to run whenever.
  - Editing, running and discarding events no longer need an event pack. Re-roll on a
    hand-written event draws from the pack (Suggest).
- **NPCs:** "Add a blank NPC" (`createNpc`): name, kind, role, clearance. Each empty field
  shows **Suggest**, which re-rolls that field.
- **Sectors:**
  - "Blank sector" (`newSector`) with 1–12 empty subsectors.
  - The **room-list editor** (`setSubsectorRooms`) edits a subsector's name, its rooms
    (add, remove, change type) and its links. Links are written on both sides. Save
    either keeps the list only, or saves and lays the floor out again; locked rooms stay
    put.
  - Clicking a room on the map now **selects** it (it used to toggle the lock). The
    selected room can be renamed, retyped, given a clearance, made secret, and locked
    (`editRoom`).
- **Your own maps:** "Manage Foundry scenes" (`setVttOptions`, state v10) off means no map
  goes to the VTT, so Foundry's Scenes are left alone.
- **Touched:** all of these count as building by hand in their area (Mission, Pacing,
  People, Sector).

### Phase E — grid editor
7. Grid editing of any floor, with validation warnings. Foundry scenes are rebuilt from the
   edited floor, as now.

**Phase E done.** As built:
- **Engine:** `setFloor` replaces a subsector's floor, checked for shape. Rows must match
  the size and contain only rock, hallway and passage characters. Ids must be unique,
  rooms must have known types, and doors, hallways and ducts must be well formed.
  Size is 8–400 squares, and full-scale blocks keep their size. The room list follows
  the floor.
- **Warnings** (`checkFloor`) never block a save:
  - rooms off the edge or overlapping;
  - doors not on a wall between two spaces;
  - vents outside their room;
  - ducts that don't join two rooms;
  - rooms that can't be reached on foot even through secret doors.
- **Console** (`grid-editor.ts`): "Edit in the grid editor" on any floor, or "Draw this
  floor in the grid editor" on a subsector with none (blank 60 × 40). Edits happen on a
  local draft; Save sends the floor, and "Close without saving" drops it.
  - **Tools:** select and drag rooms or select doors; draw a room (drag, at least 2 × 2);
    paint hallway, secret passage (a–z) or rock; doors (click a wall to place one, click
    again to remove it, or choose another kind to change it); set a vent; a duct between
    two rooms.
  - **Side panel:** the selected room's name, type, clearance, position and size,
    secret, deadzone, lock and delete; the selected door's kind, clearance and length;
    hallway records (kind, add, remove, secret with its passage letter, which events and
    reveals use); ducts. The floor can be resized.
- **Foundry:** a resized floor resizes the Scene before its walls are rewritten, because
  walls past the old edge are refused. A client without a canvas throws while redrawing,
  so the resize is never fatal.

### Phase F — play-throughs
8. `npm run e2e` gains two runs:
   - **Unprepared GM:** Quick start, then the feed alone through a mission. Obligations
     are accepted by doing nothing; the Computer die prompts a correction; a failed roll
     shows the consequence table.
   - **Hand GM:** everything hand-made, including a grid-edited floor, with every area
     pinned Quiet; check that no suggestion appears unasked.

**Phase F done.** As built:
- `e2e/lib.mjs` is the shared harness. `npm run e2e` now runs `play-through.mjs`,
  `unprepared.mjs` and `by-hand.mjs` in turn, each with a fresh game.
- **Two new ideas,** so the feed alone can carry a mission:
  - "Ready to run: … → Run it" for the drawn card.
  - "… happens in X → Take the team to X" when the current beat's place is on another
    floor. The team then finds the prepared floor as previewed.
- **Unprepared GM:**
  - Every area leads.
  - Quick start makes Troubleshooters for both players, a sector and a mission with 9
    beats, and the levels stay at Lead.
  - Then 15–17 feed clicks (Advance, Issue, Run it, Take the team to…) reach Debriefing.
    Advancing never posts an event; running one does. The floor the team was taken to
    matches its obligation's preview. Nothing arrives while the GM does nothing.
  - In the first leg, a GM-controlled Troubleshooter at Most Wanted queues an IntSec
    event, and a hopeless roll queues the Computer's correction and shows the consequence
    table with starred suggestions.
- **Hand GM:** every area pinned Quiet. After each of these steps, no idea, obligation,
  inline hint, queued event or star appears:
  - two Troubleshooters made in the editor;
  - a blank sector built from a room list and laid out;
  - a room drawn in the grid editor on a grown floor and saved despite the reachability
    warning, with Foundry's walls updating;
  - a blank mission with hand-written slots, Suggest on one, and the bait note reaching
    its player;
  - a hand-written event in a room: map marker, run, and the players' line posted;
  - a blank NPC with Suggest on a field;
  - beats outlined on request with nothing prepared until "Prepare an event";
  - Difficulty Suggest and the oracle;
  - scene management off: moving the team makes no Scene.

## Exit criteria
- [x] A GM with nothing prepared gets a playable mission running in Foundry by following
      the feed alone.
- [x] A GM who builds everything never sees an unasked suggestion, and can ask in every
      area.
- [x] Levels follow each area's state, and pins override them.
- [x] Obligations name their point, and doing nothing means acceptance; nothing reaches
      players unless the GM acts.
- [x] The most important state reports are always visible; every report is reachable.
- [x] Any floor can be edited in the grid editor.
- [x] `npm test` and both play-throughs pass.

## Resolved questions
1. **Granularity:** per area, Auto by default, with pins.
2. **Time nudges:** defaults of 10-minute lull, 20-minute waiting objective, 15-minute
   spotlight and a 3-hour session, all as settings, active only at Lead.
3. **Where:** console only; a Foundry GM sidebar is on the todo list.
4. **Table poll:** no. The GM makes the decisions; the table reacts to the world the GM
   describes.
5. **Hand-made sectors:** both the room-list editor and a grid editor; generated floors
   are editable in the grid editor.
6. **Beats:** yes; the feed is built on them.

7. **Ideas lane:** keep three lanes for now and revisit with data from play.
8. **Obligations to post something** (a prepared Computer correction, heat or aftermath
   event) **stay queued until moot**, rather than lapsing. Each trigger names its moot
   point:
   - Computer correction: the team moves to another floor, or the phase changes.
   - IntSec heat: the Troubleshooter's flags drop below 4, or they die.
   - Decant: the next mission.
   - Aftermath: a new combat starts, or the phase changes.

   Prepared beat content is accepted when the GM advances, but only made ready (its event
   becomes the drawn card), not posted.

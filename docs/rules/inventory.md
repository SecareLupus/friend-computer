# Perfect Edition rules inventory

Every mechanic in the Core Rulebook's rules chapter (pp. 10–55, plus cheat sheets
pp. 137–138 and conversion notes pp. 134–136), mapped to where it will live in the
engine and when.

**IP rule (D18):** game mechanics may be in the repo, paraphrased: item stats and
effects, service group and secret society modifiers, mutant power mechanics, rule
tables. The book's descriptive and flavour text may not. Generator content (NPC lists,
mission tables) stays user-supplied (D10). Mechanics data will live in `content` as
paraphrased data files, added in M1.

**Status:** drafted from the book by Claude; every row checked against the book text
(rule, pages, notes, missing mechanics) and corrected; gaps ruled on by Desmond (D20).
Page numbers are the book's printed page numbers.

## Legend

- **Module:** proposed home in `core` (or another package). ✅ = implemented.
- **M:** milestone. M1 = rules + Foundry, M2 = generators + missions, M3 = standalone GM app.
- **GM:** ✋ = the outcome is GM judgement; the engine records the result and offers
  prompts but does not decide it.
- **HR:** a house rule (D17) changes how we implement it.

## Core roll

| Mechanic | Rule (paraphrased) | Pages | Module | M | Notes |
|---|---|---|---|---|---|
| NODE | Dice pool = Stat + Skill + equipment Level + modifiers, plus one Computer die always | 27, 137 | `node` ✅ | M0 | Book is inconsistent on whether "NODE" counts the Computer die (p27 example contradicts itself; p28 excludes it; p34 and p137 include it). We define NODE *without* it. |
| Success | Each d6 on 5–6 is a success; meet or beat DIFF to succeed | 27, 137 | `node` ✅ | M0 | |
| Computer die | Succeeds on 5 or the symbol (6); symbol draws the Computer's attention to the whole area | 27–28, 32, 137 | `node` ✅ | M0 | ✋ GM picks the consequence. In combat the Computer may also act first next round (see Initiative); star range in Treason |
| Negative NODE | Roll \|NODE\| dice + Computer die; each failed die cancels a success. Equipment Level is added first, so it can lift NODE to 0 or above | 27, 29, 137 | `node` ✅ | M0 | Floor at 0 is ours; book silent. p137 omits the Computer die here; p27 includes it |
| Zero NODE | Only the Computer die | 29, 137 | `node` ✅ | M0 | |
| Difficulty | DIFF 1–5 (Easy … "super hard"); GM may hide it | 27, 32 | `roll` ✅ | M1 | No hard cap stated; combat usually 1–3. Engine allows ≥ 1. |
| Stat + Skill choice | GM picks; may pick a bad combination on purpose | 27 | `roll` ✅ | M1 | **HR (D17):** negotiated; player may counter-propose |
| Resolution sequence | Describe → DIFF → Stat+Skill → add gear + Computer die → roll → attention → Moxie window | 27 | `roll` ✅ | M1 | **HR (D17)** adds negotiation and secret rolls |
| GM doesn't roll | NPC outcomes come from player rolls | 28, 33, 48 | `roll` ✅ | M1 | **HR (D17):** GM rolls only for secret outcomes |
| Shortfall consequences | Outside combat: one consequence per missing success; GM chooses kind. In combat a failure is a wound instead | 28, 33 | `roll` ✅ | M1 | ✋ Engine reports the shortfall count only |
| Situational penalties | GM may add NODE penalties (distance, movement, complaining) | 137, 11 | `roll` ✅ | M1 | ✋ Free modifier on the roll. Book lists these for combat only. **D20:** allowed on any roll |
| Success modifiers | Some effects add/remove successes after the roll, not dice (armour removes 1 per Level) | 33, 37–41, 137 | `roll` ✅ | M1 | **D20 (house rule):** gear + armour, then modifiers, are declared before the roll; Moxie flips after |
| GM fiat | GM may override any rule at any time | 12, 32, 54–55, 137 | all ✅ | M1 | Every computed result must be GM-overridable. Done: full-record character edits, roll adjustments, consequence buttons |

## Moxie

| Mechanic | Rule (paraphrased) | Pages | Module | M | Notes |
|---|---|---|---|---|---|
| Pool | 8 at the start of each session; 8 is the max | 17, 21, 30 | `moxie` ✅ | M1 | **D20:** never above 8, from any source |
| New clone | Arrives with 4 | 30–31, 35 | `clones` ✅ | M1 | |
| Earning | Fixed: +2 Troubleshooter of the Weekcycle, +2 secret objective met. GM awards: ~2 for voluntarily playing your own button (0 if the GM pressed it), some for pressing another Troubleshooter's buttons, 1+ for entertaining or encouraged play | 13, 26, 30, 47, 54 | `moxie` ✅ | M1 | ✋ p48 example gives 1 (may be for the joke, not the button) |
| Flip dice | After a roll, any player may spend 1–5 to flip that many dice; roller spends first; done openly | 27–28, 30 | `roll` ✅ | M1 | **D20:** attacker before defender, then others. Flipping can't cancel or create Computer attention. **HR (D17):** blind spending on secret rolls. |
| Mutant power | Spend 1–5; more Moxie, bigger effect | 31, 42 | `powers` ✅ | M1 | ✋ |
| Favours | Spend 1–5 for a service group or secret society favour; no roll; player explains, GM approves or refuses and sets the cost | 11, 31, 84, 93, 137 | `favours` ✅ | M1 | ✋ GM decides result and timing. pp84/93 suggest costs per group/society |
| Losses | Stress events and item effects remove Moxie; −2 for a failed secret objective; −1 for using a medkit on a dead clone | 11, 13, 34, 39–42 | `moxie` ✅ | M1 | ✋ Some items reduce or cancel loss (p39, p41) |
| Losing It | At 0 Moxie, GM picks one of the character's buttons; player acts it out to the extreme until GM grants 1 Moxie or death. If unclear, they attack whatever the buttons name | 30–31, 48, 137 | `moxie` ✅ | M1 | p30 vs p31 disagree. **D20:** either ends it |

## Character

| Mechanic | Rule (paraphrased) | Pages | Module | M | Notes |
|---|---|---|---|---|---|
| Stats | Brains, Chutzpah, Mechanics, Violence; range −5…+5 | 16, 20–21, 26 | `character` ✅ | M1 | |
| Skills | 4 per Stat, 16 total; range −5…+5 | 16–17, 20 | `character` ✅ | M1 | Skill names are game terms; fine to use |
| Name | First name, clearance letter, home sector, clone number | 15, 20 | `character` ✅ | M1 | Clone number updates on death |
| Clearance | Infrared → Ultraviolet; Troubleshooters start Red | 5, 15, 20, 32, 61 | `character` ✅ | M1 | Used by initiative and Treason Star rules |
| Public vs secret side | Public: identity, stats, wellness, assigned gear. Secret (GM-only): society, objective, mutant power, treasonous gear, evidence, favours | 15–17 | `character` + audience ✅ | M1 | Secret fields: audience = owning player + GM (D5) |
| Buttons | One Violence and one Treason button, each an observable trigger | 16, 20, 46, 47 | `character` ✅ | M1 | A correction (public hating) adds a second Violence button. Moxie for playing them: see Earning |
| Mandatory Bonus Duty | Six team roles; set before play or at the briefing (volunteered, assigned by skill, or random); responsibility, no authority | 14–15, 20 | `character` ✅ | M1 | |
| XP Points | Currency; start at 200; fines and awards (+200 Weekcycle, −100 each for a failed mission, ±100/200 secret objective); carries to new clones | 13, 17, 21, 26, 28–29, 35 | `xp` ✅ | M1 | ✋ amounts |

## Character creation

| Mechanic | Rule (paraphrased) | Pages | Module | M | Notes |
|---|---|---|---|---|---|
| Skill draft | Round-robin: one player sets a Skill to +N and the next player clockwise must take it at −N; rounds N = 1…5, new starting player each round; Guns starts at +2 | 20–21 | `creation` ✅ | M1 | Multi-player, so a natural fit for the engine; collision rule moves to the next unrated Skill in sheet order |
| Non-competitive option | Each player gives five Skills +1…+5 and five others −1…−5, one of each value; Guns +2; the rest 0 | 21 | `creation` ✅ | M1 | |
| Stat derivation | Stat = number of its Skills that are positive (0–4) | 20 | `creation` ✅ | M1 | Computed before group/society modifiers |
| Creation picks | Service group (GM may let players choose), secret society and mutant power, each from its table | 16, 20–21 | `creation` + `content` ✅ | M1 | |
| Group/society modifiers | Service group: +1 Stat, −1 to two Skills. Society: +2/−2 to two Skills, never Stats. Cap ±5; any excess is lost | 21–22 | `creation` + `content` ✅ | M1 | Paraphrased data (D18); verify cells against the PDF, extraction split them. p21 example contradicts the table for one group. |
| Starting state | 8 Moxie, 200 XP, no wounds or flags, clone #1 of 6, objective blank until briefing; assigned gear = Red laser pistol + Red reflec armour | 17, 20, 21, 35 | `creation` ✅ | M1 | |

## Combat, initiative, wounds

| Mechanic | Rule (paraphrased) | Pages | Module | M | Notes |
|---|---|---|---|---|---|
| Initiative | Computer first, then by clearance highest → lowest; same clearance acts simultaneously | 32, 137 | `initiative` ✅ | M1 | GM slots NPCs freely. Table order: GM picks a starting player, then clockwise, rotating each round. A Computer symbol on a combat roll lets the Computer act first next round ✋ |
| Initiative bump | Take −1 NODE per clearance step up, max 5, on that roll | 32, 36, 137 | `initiative` + `roll` ✅ | M1 | Players may outbid each other |
| Attack | Normal roll; GM sets a secret DIFF | 32, 36 | `roll` ✅ | M1 | |
| Defence | No defence roll; act first or wear armour | 33, 137 | — | — | Nothing to model |
| Damage | Net successes (after armour) = DIFF → Hurt; each extra success, one step worse | 34, 37, 135, 137 | `wounds` ✅ | M1 | Beyond Dead: no effect |
| Failed combat roll | Player takes a wound | 33 | `wounds` ✅ | M1 | ✋ severity |
| Armour | No roll; removes successes equal to its Level from incoming hits, after the roll | 33, 37, 135 | `roll` ✅ | M1 | **D20 (house rule):** declared before the roll. Type limits (lasers only etc.) are item data |
| Wound track | Fine, Hurt (−1), Injured (−2), Maimed (−3), Dead | 17, 34, 137 | `wounds` ✅ | M1 | **D20:** worst checked wound only |
| Escalation | Already-checked box → next unchecked, more severe | 34, 137 | `wounds` ✅ | M1 | |
| Generic wound | Non-roll harm: check the first unchecked box | 34 | `wounds` ✅ | M1 | ✋ |
| Healing | Medkit: meet DIFF → remove the most severe wound, +1 more per extra success; its Treason effect makes a wound one step worse. Docbot ✋: heal one, heal all, or cause wounds | 34, 40 | `wounds` ✅ | M1 | Item entry extends the general rule (no conflict). Medkit on a dead clone: −1 Moxie (see Losses) |
| No positioning | No movement or area rules | 33 | — | — | Maps (M2, D22) carry no movement rules |

## Treason

| Mechanic | Rule (paraphrased) | Pages | Module | M | Notes |
|---|---|---|---|---|---|
| Stars and flags | 0 Loyal … 4 Wanted, 5 Most Wanted (anyone may kill them) | 17, 45, 137 | `treason` ✅ | M1 | |
| Attention range | Stars widen the Computer-symbol range: 6 → 5–6 → … → 2–6 | 45 | `node` ✅ | M0 | 5 stars: extrapolated to any face (ours). Only attention widens; the die still succeeds only on 5 or the symbol |
| Escalation | Gaining a flag you already have = one step further | 45 | `treason` ✅ | M1 | Treated as +1 star |
| Assigning stars | One per incident, only to lower clearance; same clearance asks the Computer (GM decides); no evidence → star backfires on the accuser | 45–46 | `treason` ✅ | M1 | ✋ Needs a player-initiated accusation workflow |
| Removing stars | Weekcycle award (−1), certain drugs, new clone (all cleared) | 13, 35, 40 | `treason` ✅ | M1 | |
| Corrections | GM-chosen punishments: execution, warning, throttling, fines, prescriptions, public hating, brainscrub, deletion | 46 | `treason` ✅ | M1 | ✋ Mechanical ones get engine support: warning = +1 flag and a Hurt wound; throttle = initiative −1; public hating = extra Violence button; brainscrub = Brains 0, other Stats −1; deletion. Corrections don't remove flags |
| Failed mission | Whole team fined and +1 flag | 13 | `debrief` | M2 | |

## Clones

| Mechanic | Rule (paraphrased) | Pages | Module | M | Notes |
|---|---|---|---|---|---|
| Six clones | Start at clone 1 | 15, 20, 35 | `clones` ✅ | M1 | Optional campaign rule: a fresh six clones each mission, same character (p110) |
| Replacement | Arrives when the GM likes; loses the last ~5 minutes of memory | 35 | `clones` ✅ | M1 | ✋ timing |
| Carried over | Clearance, society, power, XP, all gear | 35, 42 | `clones` ✅ | M1 | |
| Reset | 4 Moxie, wounds and flags cleared | 35 | `clones` ✅ | M1 | |
| Old treason | Corrected treason can't be re-punished; uncaught treason can | 35 | `treason` ✅ | M1 | ✋ |
| Extra clones | Book: lower the clone number by 1 | 13, 26 | `clones` ✅ | M1 | **D20 replaces this:** clone number is identity (+1 per death); clones remaining is a separate pool |
| Dead-dead | No clones left, or Deletion; earns no UP | 17, 26, 46, 71 | `clones` ✅ | M1 | |

## Missions and advancement

| Mechanic | Rule (paraphrased) | Pages | Module | M | Notes |
|---|---|---|---|---|---|
| Mission phases | Alert, Briefing, MBD assignment, Outfitting, Mission, Debriefing | 14 | `mission` ✅ | M2 | Generator (D10) ✅: briefing and secret objectives issued from the console |
| Secret objective | Reward on success, penalties on failure | 13, 26 | `debrief` ✅ | M2 | **D20:** the GM picks XP/Moxie, shot, or both per failure |
| Troubleshooter of the Weekcycle | Debriefing vote; winner gets XP, Moxie, −1 flag, +1 clone, +1 UP | 13, 26 | `debrief` ✅ | M2 | Vote differs: p13 each votes for someone else, GM breaks ties; p26 open vote per Troubleshooter, all tied get the award. **D20:** GM breaks ties, and may award all tied ✋ |
| Upgrade Points | Earned at debriefing (not if dead-dead): +1 reached debriefing, +1 objective met, +1 Weekcycle. Spend only at debriefing, unspent carry over: Stat +1 = 3, Skill +1 = 1 (max 5), clone = 1 | 26 | `debrief` ✅ | M2 | Spending is the meta-layer (D22). The book's "1–3 UP" is the sum of these awards |

## Equipment, powers, Coretech, NPCs

| Mechanic | Rule (paraphrased) | Pages | Module | M | Notes |
|---|---|---|---|---|---|
| Equipment Level | Adds that many dice; never negative | 17, 29, 37 | `roll` ✅ | M1 | |
| Success/Treason effects | Item effect on meeting DIFF / on failing | 29, 37 | `roll` + `content` ✅ | M1 | ✋ Engine shows the item's effect text; GM applies it |
| Item clearance | Above-clearance or "Treason" items are illegal unless assigned | 17, 37 | `treason` ✅ | M1 | |
| Item catalogue | Weapons, armour, apps, drugs, restraints, misc | 38–42, 52 | `content` ✅ | M1 | Paraphrased mechanics data (D18) |
| Mutant power use | Secret note to GM (target, power, 1–5 Moxie); a cover action is announced aloud and always fails; its roll, at a GM-set DIFF, sets how well the power works. Something always happens, but the GM decides what (can misfire); an illegible note gets the worst result | 31, 42–43 | `powers` ✅ | M1 | Secret note = GM-only player action. Fits D5/D6. ✋ |
| Power list | 16 powers with example mishaps | 23, 44–45 | `content` ✅ | M1 | Paraphrased mechanics data (D18). Creation table omits one power. |
| Coretech | AR overlay (names, stars), messaging, recording, memory backup | 30, 138 | adapters ✅ | M1 | Messaging = player notes (D6), delivered privately. Overlay = actor names and the sheet. Recording and memory backup are narrative: nothing to model |
| Deadzones | No Coretech, no Computer observation | 30, 45 | `map` ✅ | M2 | A room flag on generated floors (GM-only) |
| NPC types | "Somebody" (detailed, no stats) and "Nobody" (quirks, looks, plans) | 48–51 | `npc` ✅ | M2 | Our own lists (D18), roles tied to room types; no stats (p48) |
| Cards (from Red Clearance Edition) | Optional in Perfect Edition; action cards as inspiration only | 135 | UI | — | **D19:** cards are how the UI shows actions and inventory; no card mechanics |

## Rulings

The five gaps raised in the first draft are settled in **D20** (`docs/DECISIONS.md`).

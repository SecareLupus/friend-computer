# friend-computer

A GM toolkit and rules engine for **Paranoia: Perfect Edition**, with a thin adapter
for Foundry VTT.

*Unofficial fan project. Not affiliated with or endorsed by Mongoose Publishing.
PARANOIA is a trademark of Eric Goldberg and Greg Costikyan, used under license by
Mongoose Publishing.*

## Layout

| Package | Role |
|---|---|
| `packages/core` | Rules engine. Pure TypeScript; no DOM, network, storage or VTT code. |
| `packages/gm-app` | Local GM app. The single authority: game state, approval queue, Foundry link. |
| `packages/foundry` | Foundry VTT system. Input/output only; no rules. |

Design decisions: [`docs/DECISIONS.md`](docs/DECISIONS.md). Current plan:
[`docs/plans/M0-foundations.md`](docs/plans/M0-foundations.md).

## Development

Requires Node 24 (`.nvmrc`; `fnm use` or `nvm use`).

```sh
npm install
npm run check   # typecheck + lint + test
```

### GM server and console

The GM server (D21) runs the engine, keeps the game on disk and serves the GM console on
<http://localhost:47321> (this machine only).

```sh
npm run dev:gm                     # console served from source (development)
npm run start:gm                   # console built first
npm run dev:gm -- --game tuesday   # another game; see --help for --data-dir and --port
```

Games are kept in `~/.local/share/friend-computer/games/<name>/` (an action log plus
snapshots). Back a game up by copying its folder.

### Foundry VTT (V14)

```sh
npm run link:foundry    # symlink packages/foundry into Foundry's Data/systems (once)
npm run build:foundry   # or watch:foundry while developing
```

Create a world on the **Friend Computer** system. As GM, open the console from a
Troubleshooter sheet or with Ctrl+Shift+F, and allow the connection once in the
console. See [`docs/spikes/gm-app-link.md`](docs/spikes/gm-app-link.md).

The **Mission briefing** panel generates a mission and a secret objective for each
Troubleshooter. Lock what you like, re-roll or pick from three for the rest, then issue
it: players get the briefing in chat and their objectives privately. You can also import
the Paranoia Super Mission Generator's grammar data as a mission pack.

For a game with no preparation, use the console's **Mission** panel: one click gives every
connected player a random Troubleshooter, another hands out duties, and the phase bar
walks the mission from Alert to Debriefing. Save the team as a roster to reuse it, or
start the next mission in the same game for a campaign.

The console's **Sector** panel generates a self-sufficient sector of rooms and hallways
and puts the team's floor into Foundry as a Scene with walls and doors. Secret rooms,
passages, doors and air ducts stay on the GM's map until you tick them to show players.
Click rooms to lock them before re-rolling a floor. Choose **Full scale** for a whole sector sized for
its population; it is built block by block as the team moves.

**Next up**, at the top of the console, is how much help you get. Each area (team,
sector, mission, pacing, NPCs, rulings) has its own level: the engine **leads** while
you've built nothing there, **helps** once you have, and stays **quiet** when you say
"I've got this" or pin it. The feed keeps three lanes:
- **Obligations:** prepared things that will be used unless you change them, such as the
  team's next floor or the next beat's event.
- **Ideas:** Quick start, Advance, a lull, a waiting objective, someone out of the
  spotlight.
- **State:** the most important facts on top, the rest one click away.

**Running play from Foundry:** the GM gets a Friend Computer tab in Foundry's sidebar,
hidden from players. Prepare in the console, then play from the tab. It has these tabs:
- **Feed:** obligations, ideas, reports and assist levels.
- **Rolls:** request rolls and run them through; accusations, powers and favours.
- **Rulings:** consequence tables and the oracle.
- **Events:** draw, edit and run events.
- **Beats:** advance through the mission.
- **Team:** wounds, Moxie, flags and XP; deliver objectives.
- **Map:** move the team; show secrets.

The console must stay open, because it is the engine.

**Tables and looks (M3.6):**
- **Favour menus:** players can pick a typical favour from their service group's or secret
  society's menu, and the GM sees its usual price.
- **Bots:** bots have their own NPC tables, including the brain's past lives and the state
  of its asimov algorithms.
- **Details:** the GM can roll "Alpha Complex details" (vidshows, snacks, rumours,
  celebrities and more) from the console or Foundry.
- **Maps:** rooms are coloured by clearance and patterned by the service group that runs
  them, with a map key in the console.
- **Tokens:** Troubleshooter tokens wear their clearance colour.

All of this is shapes and colours; there is no tile art.

Everything can also be **built by hand**:
- a blank mission, section by section and objective by objective (with bait notes);
- events written and placed on the map, or kept to run whenever;
- blank NPCs;
- a blank sector built from room lists;
- any floor redrawn in the **grid editor**.

Wherever a field is empty, **Suggest** fills it on request. If you draw your own maps in
Foundry, turn off "Manage Foundry scenes".

**Beats** outline the mission with target times. Advancing one moves the mission's phase
and readies its prepared event. Failed rolls bring up a consequence table, The
Computer's die prepares a correction, and the **Oracle** answers open questions for you
alone.

The **Events** panel draws a random event that fits where the team is (about half of
them in hallways), and stocks new floors with events you can open from map markers.
Players see nothing until you run one. While secret objectives are waiting to be found,
some events are how they turn up.

The **NPCs** panel makes walk-on Nobodies and important Somebodies to fit any room of
the team's floor, and drops them into combat. At the end, move the mission to
**Debriefing**: players vote for Troubleshooter of the Weekcycle in their panel, you rule
on the objectives and finish, and everyone sees the results. Upgrade Points are the score
of a one-shot; tick the campaign options to let players spend them and keep XP.

To let players make their own Troubleshooters, start **Character creation** in the
console with the players who are connected. Each player fills in their own from the Friend Computer panel in
Foundry (it opens itself), and the Skill draft runs there turn by turn. The GM can act
for any seat, finishes creation, and can edit anything afterwards.

### Play-through test

`npm run e2e` plays a scripted session against a real local Foundry: guided creation,
open and secret rolls, combat, a death and new clone, an accusation, and a GM server
crash mid-roll, checking that no secret reaches another player's client. It is not run
in CI, because the Foundry server is licensed.

It needs Foundry running on <http://localhost:30000> (`FC_FOUNDRY_URL` to change) with a
world on the Friend Computer system, a GM user and two player users without passwords
(`FC_GM`, default `Gamemaster`; `FC_PLAYERS`, default `Player2,Player3`), and port 47321
free (the script starts its own GM server with a throwaway game). Install the browser
once with `npx playwright install chromium`. `FC_HEADED=1` shows the browsers.

### Your rulebooks

Put your own PDFs in `books/`. The folder is git-ignored: rulebooks are copyrighted
and must never be committed.

## License

[AGPL-3.0-or-later](LICENSE). Other licensing may be available on request.

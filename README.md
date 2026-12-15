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

### Your rulebooks

Put your own PDFs in `books/`. The folder is git-ignored: rulebooks are copyrighted
and must never be committed.

## License

[AGPL-3.0-or-later](LICENSE). Other licensing may be available on request.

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

Run the GM console: `npm run dev:gm`, then open <http://localhost:47321>.

### Your rulebooks

Put your own PDFs in `books/`. The folder is git-ignored: rulebooks are copyrighted
and must never be committed.

## License

[AGPL-3.0-or-later](LICENSE). Other licensing may be available on request.

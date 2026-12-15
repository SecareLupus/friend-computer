# Adapter contract

How to connect friend-computer to a platform (a VTT, the GM app's own panels, a
chat bot). You should be able to write a new adapter from this page and the types in
`packages/core/src/adapter.ts`.

## Roles

- **Host:** exactly one: the GM server (D9, D21). It owns the only `GameState`, runs
  `apply`, persists through a `StateStore` (`initialize` a new game, then `commit` each
  action with its resulting state), and fans events out. `startHost()` in core is the
  reference implementation; `packages/gm-server` stores games on disk.
- **Adapter:** any number. An input/output device. It **runs no rules** and holds no
  authoritative state.

```
 player/GM input ──► Adapter.connect(submit) ──► Host: apply → save → deliver
                                                                        │
 rendered output ◄── Adapter.deliver(events) ◄──────────────────────────┘
```

## The interface

```ts
interface Adapter {
  readonly id: string;
  deliver(events: readonly GameEvent[]): Promise<void>;
  connect(submit: (action: Action) => Promise<SubmitResult>): Unsubscribe;
}
```

## Rules for adapters

### Input

1. **Identity comes from the platform, never from the client.** Set `action.by` from
   the platform's authenticated identity (in Foundry: the user who sent the socket
   message). A client claiming to be the GM, or another player, must not be trusted.
2. **Map platform users to engine `PlayerId`s** consistently. The GM is
   `{ kind: "gm" }`, not a player id.
3. **Show errors to the user who acted.** `submit` returns `{ ok: false, error }` for
   invalid or unauthorised actions; nothing has changed in that case.
4. **Host unreachable:** refuse the action in-fiction ("Friend Computer is offline").
   Do not queue it (D9).

### Output

5. **Deliver each event to exactly its audience:**

   | `audience` | Who sees it |
   |---|---|
   | `{ kind: "gm" }` | GM only |
   | `{ kind: "all" }` | everyone |
   | `{ kind: "players", playerIds }` | those players **and the GM** |
   | any of the above with `excludeGm: true` | as above, minus the GM *(placeholder, D5: adapters may ignore until wired)* |

   The GM receives every event unless `excludeGm` is set (D5). A player-to-player note
   delivered to the GM must be labelled **OOC** (D6).
6. **Never show more than the audience allows.** If the platform cannot deliver
   privately (no whispers), show the event to the GM only and say so. Never broadcast
   a restricted event. **Check what "private" means on your platform:** Foundry's
   whispers are hidden in the UI but still sent to every client, so they do not count.
7. **Ignore event types you don't render**; never throw on them. New types will be
   added.
8. **Events arrive in `id` order.** Ids are monotonic in publication order, so an
   adapter can detect a gap.
9. **Gate events** (`draftCreated`, `draftDiscarded`, `autoPublishChanged`) are always
   GM-only. Most player-facing adapters ignore them; the GM app's approval queue
   renders them.

### Failure

10. A rejected `deliver` is reported to the host (`onDeliveryFailure`) and does not
    affect other adapters or the game state. Delivery is not retried in M0.

## Guarantees from the host

- Actions are applied **one at a time, in submission order**.
- State is **saved before delivery**. If saving fails, the action is rejected and
  nothing is delivered.
- Every adapter receives every published event.

## State mirrors (M1)

Raw `GameState` never goes to adapters: it holds drafts, the RNG and every secret.
Core projects it per audience (`packages/core/src/project.ts`):

- `PublicCharacter`: a character without its secret side. Safe for anyone; a VTT may
  store it in shared documents.
- `PlayerView`: what one player may see: every `PublicCharacter`, the secret sides of
  the characters they own, and redacted roll sessions (open rolls, plus their own
  secret ones). Deliver it **only to that player's client**, never into a shared
  document.
- `Mirror`: the public characters plus a `PlayerView` per player, sent to the VTT's
  GM client after every change. The Foundry adapter writes the public part into actors
  and passes each view on with `User#query`.

## Not yet defined

- **Reconnect and replay.** The GM server keeps an action log, but adapters cannot ask
  for missed events yet. See the "Revisit later" note under D9.

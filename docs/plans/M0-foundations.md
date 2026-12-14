# M0 — Foundations (walking skeleton)

**Status:** Complete.

## Goal

Prove the architecture end to end with one thin slice, before building features on it:

> The GM triggers a NODE roll in the GM app. It appears there as a **Draft**. The GM
> approves it. It shows up in Foundry chat for the right audience (GM only, everyone,
> or one player). Separately, a player-to-player note sent in Foundry reaches the
> recipient, and also reaches the GM labelled **OOC**.

This exercises the riskiest parts at once: pure core, audience routing, the approval
gate, and the GM app ↔ Foundry link. See `docs/DECISIONS.md`.

## Out of scope

Real character sheets, full rules, generators, maps, cards, AI/companion, RAG,
content packs, the public package listing.

## Tasks

### 1. Repo skeleton
- npm workspaces monorepo, Node 24 LTS (`.nvmrc`), TypeScript 6.0 `strict` (pinned: typescript-eslint
  does not support TS 7 yet).
- Packages created now: `core`, `foundry`, `gm-app`. (`content` and `companion` wait
  for their milestones.)
- Vitest for `core`; ESLint with a minimal config.
- `README.md` with dev setup; `LICENSE`: AGPL-3.0-or-later (D15).

### 2. Core: RNG, actions, events
- Seeded RNG: small self-contained generator (e.g. sfc32) with serialisable state.
- Types: `Action`, `Event`, `Audience` (`gm | all | players[] | actor-only`),
  `GameState`.
- `apply(state, action) → { state, events }`. The RNG state lives inside `GameState`,
  so `apply` is fully pure and an action log replays deterministically.
- One action: `rollNode` (NODE dice pool + Computer die), enough to carry the slice.
  Exact rules are verified in M1; M0 only needs a believable roll.
- Unit tests: same seed gives the same result; audience is set correctly.

### 3. Approval gate (in core)
- Gated: GM-issued content events whose audience reaches players. GM-only output and
  player-issued actions are never gated (D7).
- Lifecycle: `draft → published` or `draft → discarded`. There is no separate
  "approved" state: approval *is* publication, and delivery is the adapter's job.
- Drafts live in `GameState.gate`; the GM gets a GM-only `draftCreated` notice.
- Event ids are assigned at publication, so they follow delivery order.
- Pre-approval: `preApproved` on the action (GM wrote it and hit send) and standing
  `setAutoPublish` rules per event type.
- Dice are fixed when drafted; discarding does not re-roll.
- Unit tests for each path.

### 4. Adapter contract
- A TypeScript interface every adapter implements: load/save state, deliver an event
  to an audience, receive player actions.
- A short doc, `docs/adapter-contract.md`, so a future VTT adapter can be written
  from it alone.

### 5. Spike: GM app ↔ Foundry link
The GM's Foundry client is the relay: player actions travel player → Foundry server →
GM's Foundry client → GM app, and back. Find a link between the GM's Foundry tab and
the GM app that works in both deployment targets (D16): Foundry on the same machine,
and Foundry on a LAN server. Candidates, in order:
1. **Foundry opens the GM app in a popup window; they talk via `postMessage`.**
   Works whatever host Foundry is on, since the GM's own browser loads both.
   Risk: the link dies if either window closes.
2. **WebSocket from the GM's Foundry tab to a GM app server on `localhost`.** Fine
   when Foundry is local. With Foundry on a LAN server, Chrome's Local Network
   Access may show a permission prompt; test whether a one-time prompt is acceptable.
3. **Local HTTPS with a locally trusted certificate (mkcert)** if Foundry is served
   over HTTPS and 2 is blocked as mixed content.

**Status:** candidate 1 was built as part of task 6 (end-to-end testing needs a link,
and a throwaway loopback would duplicate it). Player clients reach the GM client with
Foundry's `User#query`, whose handler receives the server-authenticated sender.
Matrix run and written up: see `docs/spikes/gm-app-link.md`. **Done.**

Test matrix: {same machine, LAN server} × {Chrome, Firefox} × {Foundry over HTTP,
HTTPS}. Also test: GM app closed mid-session → actions refused cleanly; reopened →
mirror rebuilt.

Output: a short write-up in `docs/spikes/gm-app-link.md` with results and the choice.

### 6. Foundry system skeleton
- Target the current stable Foundry release (confirm version at start of M0).
- `system.json` with id `friend-computer`, socket enabled.
- Foundry is an I/O device (D9): no rules run here.
- Minimal Troubleshooter actor as a read-only mirror of engine state.
- Input: roll button and note form send actions to the GM app via the GM's client.
- Output: chat delivery for each audience: public, GM whisper, player whisper,
  blind roll.
- Player-to-player note: routed through the GM app, delivered to the recipient and
  to the GM with the OOC label.
- GM app offline: actions refused with an in-fiction message.
- Dev install: build output linked into the Foundry `Data/systems/friend-computer`.

### 7. GM app skeleton
- Local web app (framework decided at the start of M0; default: Vite + plain TS
  or a light UI library).
- Approval queue: list drafts, approve or discard.
- Button that triggers a `rollNode` with a chosen audience.

### 8. Perfect Edition rules inventory
- `docs/rules/inventory.md`: each mechanic → engine module → milestone, with a page
  reference. Paraphrase only, never quote the book (keeps the repo IP-clean).
- Drafted and checked row by row against the book text; Desmond rules on gaps.

### 9. CI
- GitHub Actions (`.github/workflows/ci.yml`): `npm ci`, typecheck, lint, test, then
  build the Foundry system and the GM app. Node version from `.nvmrc`.

## Exit criteria

- [x] `npm test` passes; core has no DOM, network or Foundry imports (enforced by
      compiler and lint).
- [x] The end-to-end slice in **Goal** works in a real Foundry world with one GM and
      two player clients.
- [x] Spike write-up done and link approach chosen (popup + `postMessage`).
- [x] Adapter contract doc written.
- [x] Rules inventory checked against the book (every row; corrections applied).
- [x] Slice works with Foundry on the same machine **and** on a LAN address
      (HTTP and HTTPS, Chromium and Firefox). A separate LAN host is untested.
- [x] CI green on GitHub (first run on `8d4d39d`).

## Open questions

None blocking. Resolved: deployment targets (D16), authority model (D9),
license (D15).

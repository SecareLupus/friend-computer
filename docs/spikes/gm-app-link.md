# Spike: GM app ↔ Foundry link (M0 task 5)

**Decision:** candidate 1. Foundry opens the GM app in a popup window, and the two
talk with `window.postMessage`. Candidates 2 (localhost WebSocket) and 3 (mkcert)
were not needed.

## How it works

```
player client ──User#query──► GM's Foundry tab ──postMessage──► GM app popup (localhost:47321)
                (server stamps sender)          ◄──postMessage──  host: apply → save → deliver
```

- The GM opens the console from Foundry (sheet button or Ctrl+Shift+F). The popup gets
  `?foundryOrigin=<Foundry origin>` and talks only to its opener at that exact origin.
- Foundry accepts messages only from the popup window at the configured GM app origin.
- The first connection from a new Foundry origin needs the GM's confirmation in the
  GM app; the answer is remembered. This stops an arbitrary website from opening the
  localhost console and acting as the GM.
- Player actions reach the GM's client via Foundry's `User#query`. Its handler gets the
  sender from Foundry's server session, so `by` cannot be forged (tested).
- Protocol: `packages/core/src/bridge.ts`. Foundry side: `packages/foundry/src/bridge.ts`.
  GM app side: `packages/gm-app/src/bridge.ts`.

## Results

Foundry V14 build 371, world `friend-computer-test`. GM app always at
`http://localhost:47321`. Each run: GM logs in, opens the console with a real click,
accepts the first-connection prompt, a GM roll is drafted, approved and appears in
Foundry chat, then the console is closed and Foundry shows the offline message.

| Browser | Foundry address (GM's view) | Protocol | Result |
|---|---|---|---|
| Chromium 160 (Playwright headless) | `localhost:30000` | HTTP | ✅ |
| Chromium 160 | `192.168.1.195:30000` (LAN) | HTTP | ✅ |
| Firefox (Playwright build) | `localhost:30000` | HTTP | ✅ |
| Firefox | `192.168.1.195:30000` (LAN) | HTTP | ✅ |
| Chromium 160 | `localhost:30443` | HTTPS (self-signed) | ✅ |
| Chromium 160 | `192.168.1.195:30443` (LAN) | HTTPS | ✅ |
| Firefox | `localhost:30443` | HTTPS | ✅ |
| Firefox | `192.168.1.195:30443` (LAN) | HTTPS | ✅ |
| Headless Chrome 158 (browser harness) | `192.168.1.195:30000` (LAN) | HTTP | ✅ |

Also verified earlier (task 6) with three simultaneous clients: GM on `localhost`,
Player2 on `127.0.0.1`, Player3 on the LAN address. Audience routing, OOC labels,
forged-identity rejection, offline refusal and reconnect all worked.

## Findings

- **Mixed content is not an issue.** An HTTPS Foundry page opening the HTTP localhost
  console works: a popup is a top-level navigation, and `postMessage` is not a network
  request, so neither mixed-content blocking nor Chrome's Local Network Access applies.
- **No Local Network Access prompt** appeared with Foundry on a LAN address. Caveat:
  all runs were headless, which cannot show permission prompts. A prompt would have
  blocked the popup or handshake, and none did. Confirm once in a headed browser.
- **Popup blockers:** opening the console must come from a user gesture (a click or a
  keypress). Both entry points are gestures. If blocked, Foundry tells the GM to allow
  popups.
- **Offline detection lag:** the GM's Foundry tab polls `popup.closed` every 2 s, so the
  offline notice can lag the close by up to ~2 s. Actions sent in that window time out
  (15 s) and are then refused. Acceptable for now.
- **The link dies with either window.** Closing the GM's Foundry tab or the console
  stops play (by design, D9). Reopening the console reconnects and resumes from saved
  state.

## Limits of this test

- Browsers were Playwright and headless builds on Linux, not the GM's everyday browser.
- HTTPS used a self-signed certificate, run from a temporary Foundry config in scratch
  (sharing the real `Data` folder). The real `options.json` was not changed.
- Foundry was on the same machine as the GM app. A Foundry server on a different LAN
  host was not tested; it is expected to behave like the LAN-address rows above,
  because the browser loads both windows either way.
- Not tested: Safari, Windows, macOS.

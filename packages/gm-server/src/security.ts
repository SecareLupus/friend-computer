import { randomBytes, timingSafeEqual } from "node:crypto";

/**
 * Guards for a server on localhost (D21). Any website the GM visits can make the browser
 * send requests to 127.0.0.1, so loopback binding alone is not enough:
 * - Host header: blocks DNS rebinding (evil.example resolving to 127.0.0.1).
 * - Origin header on WebSocket upgrades: blocks other sites' scripts.
 * - Per-launch token: only pages this server served know it.
 */

export function allowedHosts(port: number): Set<string> {
  return new Set([`127.0.0.1:${String(port)}`, `localhost:${String(port)}`, `[::1]:${String(port)}`]);
}

export function isAllowedHost(host: string | undefined, port: number): boolean {
  return host !== undefined && allowedHosts(port).has(host.toLowerCase());
}

/** Origins of pages this server serves. Anything else may not open the socket. */
export function isAllowedOrigin(origin: string | undefined, port: number): boolean {
  if (origin === undefined) return false;
  return [...allowedHosts(port)].some((h) => origin.toLowerCase() === `http://${h}`);
}

export function newToken(): string {
  return randomBytes(32).toString("base64url");
}

export function tokenMatches(given: string | null | undefined, expected: string): boolean {
  if (typeof given !== "string") return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Put the token into the console page, where only same-origin script can read it. */
export function injectToken(html: string, token: string): string {
  return html.replace("</head>", `<meta name="fc-token" content="${token}" />\n</head>`);
}

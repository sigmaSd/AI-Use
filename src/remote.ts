// The requests the page can't make itself: a browser won't send Cookie, User-Agent, Referer or Sec-Fetch-* from a
// script, and the providers answer other sites' pages nothing. The page posts the address and headers to
// /api/fetch (app/ui/remote.ts), and Node makes the request from here.
//
// Only to the providers, over https: this is not a proxy to anywhere. The one other address is the share code a
// phone scans (src/pairing.ts), on the user's own network.

import { isIPv4, setDefaultAutoSelectFamilyAttemptTimeout } from "node:net";

export const PROVIDER_HOSTS = ["claude.ai", "chatgpt.com", "opencode.ai"];

/** The whole answer, body included, has to be in by then. A connection that died while the computer slept would
 *  otherwise be waited on forever; the abort also drops it, so the next request opens a new one. */
const TIMEOUT_MS = 30_000;

/** How long one address of a site may take to connect before the next is tried. Node's own 250 ms is less than a lost
 *  packet costs (sent again after 1 second, then 2 more): on Wi-Fi, a site whose only other address is an IPv6 one,
 *  on a network without IPv6, then failed at once. */
setDefaultAutoSelectFamilyAttemptTimeout(5000);

export interface RemoteAnswer {
  status: number;
  statusText: string;
  /** Where it came from in the end, redirects followed. */
  url: string;
  contentType: string;
  setCookies: string[];
  body: Buffer;
}

export class NotAllowed extends Error {}

const isProvider = (url: URL) =>
  url.protocol === "https:" && url.port === "" && PROVIDER_HOSTS.includes(url.hostname);

/** An address on a home or office network. */
export function isPrivate(host: string): boolean {
  if (!isIPv4(host)) return false;
  const [a, b] = host.split(".").map(Number) as [number, number];
  return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
}

/** A share code's address, as src/pairing.ts makes them. */
export const isShareUrl = (url: URL) =>
  url.protocol === "http:" && isPrivate(url.hostname) && /^\/pair\/[A-Za-z0-9_-]+$/.test(url.pathname);

/** Why a site couldn't be reached, for the user. fetch keeps the reason in `cause`, and when several addresses were
 *  tried, that has no message of its own: the first address's is given. */
export function whyUnreachable(e: unknown): string {
  const { name, message, cause } = e as Error;
  if (name === "TimeoutError") return "no answer in time";
  const reason = (cause ?? e) as Error & { errors?: Error[] };
  return reason.message || reason.errors?.[0]?.message || message || "can't be reached";
}

/**
 * GET `target` with `headers`. `upstream`, for tests and trials (tools/sample-providers.ts), answers in the
 * providers' place: https://claude.ai/x is asked at <upstream>/claude.ai/x.
 */
export async function getRemote(
  target: string,
  headers: Record<string, string>,
  { upstream, timeout = TIMEOUT_MS }: { upstream?: string | undefined; timeout?: number } = {},
): Promise<RemoteAnswer> {
  const url = URL.parse(target);
  if (!url || !(isProvider(url) || isShareUrl(url))) throw new NotAllowed("not an address this app asks");
  const at =
    upstream && isProvider(url) ? `${upstream}/${url.hostname}${url.pathname}${url.search}` : url.href;
  // a redirect to another site is followed without the Cookie and Authorization headers (the fetch standard)
  const res = await fetch(at, { headers, signal: AbortSignal.timeout(timeout) });
  return {
    status: res.status,
    statusText: res.statusText,
    url: res.url,
    contentType: res.headers.get("content-type") ?? "application/octet-stream",
    setCookies: res.headers.getSetCookie(),
    body: Buffer.from(await res.arrayBuffer()),
  };
}

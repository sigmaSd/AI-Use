// The computer's side of "share to phone", over the app's server (src/server.ts, src/pairing.ts): publish the
// sessions under a one-time code, then ask until the phone has taken them.

import type { TokenFields } from "../../../src/tokens.ts";

/** src/pairing.ts forgets a code after as long: this is only so the page can say so at the same time. */
export const PAIRING_TTL_MS = 2 * 60_000;

const POLL_INTERVAL_MS = 1500;

/** 64 bits: plenty for a single-use code that lives two minutes on one network, and the QR stays easy to scan. */
function randomCode(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, "0")).join(
    "",
  );
}

/** Keep `payload` for the phone to fetch once; resolves with the address to show as a QR code. */
export async function publishShare(payload: TokenFields): Promise<{ code: string; url: string }> {
  const code = randomCode();
  const res = await fetch("/api/pair/publish", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ code, payload }),
  });
  const data = (await res.json()) as { url?: string; error?: string };
  if (!res.ok || !data.url) throw new Error(data.error ?? `HTTP ${res.status}`);
  return { code, url: data.url };
}

/** Calls `onClaimed` once the phone has taken `code`. Returns a function that stops asking. */
export function pollShareStatus(code: string, onClaimed: () => void): () => void {
  const timer = setInterval(async () => {
    const s = (await fetch(`/api/pair/status/${code}`)
      .then((r) => r.json())
      .catch(() => null)) as { waiting?: boolean } | null;
    if (s?.waiting === false) {
      clearInterval(timer);
      onClaimed();
    }
  }, POLL_INTERVAL_MS);
  return () => clearInterval(timer);
}

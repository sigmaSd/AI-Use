// The server's copy of the connected sessions (src/saved.ts), which outlives the page's own (./store.ts) when the
// app's address has to change. A failure to reach it is only logged: the page's copy is already up to date.

import { pickTokens, type TokenFields } from "../../src/tokens.ts";

export async function loadSaved(): Promise<TokenFields | null> {
  try {
    const res = await fetch("/api/tokens");
    if (!res.ok) return null;
    const saved = pickTokens(await res.json());
    return Object.keys(saved).length ? saved : null;
  } catch {
    return null;
  }
}

/** In order: a session forgotten right after it was kept must stay forgotten. */
let last: Promise<unknown> = Promise.resolve();

function ask(path: string, init: RequestInit) {
  last = last
    .then(() => fetch(path, init))
    .then((res) => {
      if (!res.ok) console.warn(`[aiuse] sessions not saved: ${res.status}`);
    })
    .catch((e) => console.warn("[aiuse] sessions not saved:", e));
}

export function saveTokens(tokens: TokenFields): void {
  ask("/api/tokens", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(tokens),
  });
}

export function forgetTokens(provider: string): void {
  ask(`/api/tokens?provider=${encodeURIComponent(provider)}`, { method: "DELETE" });
}

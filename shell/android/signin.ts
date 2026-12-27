// "Sign in to …" on the phone: the provider's page in a window nodeapk opens (its docs/guide.md, openWebView), apart
// from the app's page. When it's over is decided here, as on the computer (shell/electron/signin.ts), by
// src/signin.ts. The windows share their cookies while the app is open, so the account signed in with (Google, say)
// serves the next provider; a provider's own are removed as its window closes, and all of them a while later.

import { isIn, sessionIn, SIGN_IN, workspaceOf } from "../../src/signin.ts";
import type { Provider, TokenFields } from "../../src/tokens.ts";

interface WebWindow {
  cover(text: string | null): Promise<void>;
  close(): Promise<void>;
  closed: Promise<void>;
}
/** What nodeapk's preload defines; openWebView from 0.3 on. */
export interface Shell {
  openWebView?(options: {
    url: string;
    cookiesOf: string;
    onChange: (state: { url: string; cookies: Record<string, string> }, window: WebWindow) => void;
  }): Promise<WebWindow>;
  clearWebViews?(site?: string): Promise<void>;
}

/** The cookies of one sign-in arrive one by one. */
const SETTLE_MS = 400;
/** Covered this long and still no session: something is left for the user to do on the page, so show it again. */
const COVERED_MS = 10_000;
/** How long the account signed in with is remembered, for the next provider. */
const REMEMBERED_MS = 10 * 60_000;

let forget: ReturnType<typeof setTimeout> | undefined;

async function open(shell: Required<Shell>, provider: Provider): Promise<TokenFields | null> {
  const { start, site } = SIGN_IN[provider];
  let found: TokenFields | null = null;
  let workspace: string | null = null;
  let settle: ReturnType<typeof setTimeout> | undefined;
  let covered: ReturnType<typeof setTimeout> | undefined;
  clearTimeout(forget);
  const window = await shell.openWebView({
    url: start,
    cookiesOf: site,
    onChange: ({ url, cookies: named }, window) => {
      const cookies = Object.entries(named).map(([name, value]) => ({ name, value }));
      workspace = workspaceOf(url) ?? workspace;
      if (!covered && isIn(provider, cookies, url)) {
        void window.cover("Signed in, finishing…");
        covered = setTimeout(() => void window.cover(null), COVERED_MS);
      }
      const session = sessionIn(provider, cookies, workspace);
      if (!session) return;
      clearTimeout(settle);
      settle = setTimeout(() => {
        found = session;
        void window.close();
      }, SETTLE_MS);
    },
  });
  await window.closed;
  clearTimeout(settle);
  clearTimeout(covered);
  await shell.clearWebViews(site);
  forget = setTimeout(() => void shell.clearWebViews(), REMEMBERED_MS);
  forget.unref();
  return found;
}

/** Undefined when the shell can't open a window: the page then only offers the share code and pasting. */
export const signInWith = (shell: Shell | undefined) =>
  shell?.openWebView && shell.clearWebViews
    ? (provider: Provider) => open(shell as Required<Shell>, provider)
    : undefined;

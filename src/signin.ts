// Signing in to a provider in a window of the app (shell/electron/signin.ts, shell/android/signin.ts): where each one's sign-in starts, and
// what to take from the window once it's done. The same sessions can be pasted by hand (app/ui/index.html).

import type { Provider, TokenFields } from "./tokens.ts";

export const SIGN_IN: Record<Provider, { name: string; site: string; start: string }> = {
  claude: { name: "Claude", site: "https://claude.ai", start: "https://claude.ai/login" },
  chatgpt: { name: "ChatGPT", site: "https://chatgpt.com", start: "https://chatgpt.com/auth/login" },
  opencode: { name: "OpenCode", site: "https://opencode.ai", start: "https://opencode.ai/console/login" },
};

export const isProvider = (value: unknown): value is Provider =>
  typeof value === "string" && Object.hasOwn(SIGN_IN, value);

const CHATGPT = "__Secure-next-auth.session-token";

/** The workspace an OpenCode console page is about: opencode.ai/console/wrk_…/go. */
export function workspaceOf(address: string): string | null {
  const url = URL.parse(address);
  if (url?.origin !== SIGN_IN.opencode.site) return null;
  return /^\/console\/((?:wrk|org)_[A-Za-z0-9]+)(?:\/|$)/.exec(url.pathname)?.[1] ?? null;
}

/** Whether the user is in, though the session may not be complete yet: from then on the site is only in the way. */
export function isIn(
  provider: Provider,
  cookies: { name: string; value: string }[],
  address: string,
): boolean {
  if (provider !== "opencode") return sessionIn(provider, cookies) !== null;
  // OpenCode's cookie could come before the end of the sign-in: wait for a console page as well
  const url = URL.parse(address);
  const inConsole = url?.origin === SIGN_IN.opencode.site && /^\/console(?!\/login)(\/|$)/.test(url.pathname);
  return inConsole && sessionIn(provider, cookies, "any") !== null;
}

/**
 * The session, from the cookies of the provider's own site; null while the sign-in isn't finished. `workspace` is
 * the one last seen in the window's address (OpenCode only: its usage is per workspace).
 */
export function sessionIn(
  provider: Provider,
  cookies: { name: string; value: string }[],
  workspace: string | null = null,
): TokenFields | null {
  const value = (name: string) => cookies.find((c) => c.name === name)?.value || undefined;
  switch (provider) {
    case "claude": {
      const claudeToken = value("sessionKey");
      return claudeToken ? { claudeToken } : null;
    }
    case "chatgpt": {
      // one cookie, or two when it's too long for one: half of a pair is a sign-in still being written
      const chatgptSession0 = value(`${CHATGPT}.0`);
      const chatgptSession1 = value(`${CHATGPT}.1`);
      if (chatgptSession0 && chatgptSession1) return { chatgptSession0, chatgptSession1 };
      const chatgptSessionToken = value(CHATGPT);
      return chatgptSessionToken ? { chatgptSessionToken } : null;
    }
    case "opencode": {
      const opencodeToken = value("__Host-console_session");
      return opencodeToken && workspace ? { opencodeToken, opencodeWorkspaceId: workspace } : null;
    }
  }
}

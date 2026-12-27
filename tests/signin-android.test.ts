// The phone's sign-in (shell/android/signin.ts) against a stand-in for nodeapk's windows.

import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { type Shell, signInWith } from "../shell/android/signin.ts";
import type { Provider } from "../src/tokens.ts";

let did: string[];
let change: (url: string, cookies: Record<string, string>) => void;
let closeByUser: () => void;

const shell: Shell = {
  openWebView: async ({ url, cookiesOf, onChange }) => {
    did.push(`open ${url} ${cookiesOf}`);
    const { promise: closed, resolve } = Promise.withResolvers<void>();
    const window = {
      cover: async (text: string | null) => void did.push(text === null ? "show" : "cover"),
      close: async () => {
        did.push("close");
        resolve();
      },
      closed,
    };
    closeByUser = resolve;
    change = (at, cookies) => onChange({ url: at, cookies }, window);
    return window;
  },
  clearWebViews: async (site) => void did.push(`clear ${site ?? "all"}`),
};
const start = async (provider: Provider) => {
  const result = signInWith(shell)!(provider);
  await vi.advanceTimersByTimeAsync(0);
  did = [];
  return result.then((tokens) => ({ tokens }));
};

beforeEach(() => {
  did = [];
  vi.useFakeTimers();
});
afterEach(() => vi.useRealTimers());

const NEXT = "__Secure-next-auth.session-token";

test("phone sign-in: covered at once, taken when settled, and the provider's cookies cleared", async () => {
  const result = start("claude");
  await vi.advanceTimersByTimeAsync(0);
  change("https://claude.ai/login", { other: "x" });
  expect(did).toStrictEqual([]);
  change("https://claude.ai/login", { sessionKey: "sk" });
  expect(did).toStrictEqual(["cover"]);
  change("https://claude.ai/new", { sessionKey: "sk2" });
  await vi.advanceTimersByTimeAsync(500);
  expect(await result).toStrictEqual({ tokens: { claudeToken: "sk2" } });
  expect(did).toStrictEqual(["cover", "close", "clear https://claude.ai"]);
  // the account signed in with is forgotten later, unless another sign-in starts
  await vi.advanceTimersByTimeAsync(10 * 60_000);
  expect(did.at(-1)).toBe("clear all");
});

test("phone sign-in: ChatGPT's two cookies come one after the other", async () => {
  const result = start("chatgpt");
  await vi.advanceTimersByTimeAsync(0);
  change("https://chatgpt.com/", { [`${NEXT}.0`]: "a" });
  await vi.advanceTimersByTimeAsync(1000);
  expect(did).toStrictEqual([]);
  change("https://chatgpt.com/", { [`${NEXT}.0`]: "a", [`${NEXT}.1`]: "b" });
  await vi.advanceTimersByTimeAsync(500);
  expect(await result).toStrictEqual({ tokens: { chatgptSession0: "a", chatgptSession1: "b" } });
});

test("phone sign-in: OpenCode is covered until the workspace's address, or shown again if none comes", async () => {
  const cookies = { "__Host-console_session": "st" };
  const result = start("opencode");
  await vi.advanceTimersByTimeAsync(0);
  change("https://opencode.ai/console/login", cookies);
  expect(did).toStrictEqual([]);
  change("https://opencode.ai/console", cookies);
  await vi.advanceTimersByTimeAsync(10_000);
  expect(did).toStrictEqual(["cover", "show"]);
  change("https://opencode.ai/console/wrk_1/go", cookies);
  await vi.advanceTimersByTimeAsync(500);
  expect(await result).toStrictEqual({ tokens: { opencodeToken: "st", opencodeWorkspaceId: "wrk_1" } });
});

test("phone sign-in: null when the user closed the window", async () => {
  const result = start("claude");
  await vi.advanceTimersByTimeAsync(0);
  closeByUser();
  expect(await result).toStrictEqual({ tokens: null });
});

test("phone sign-in: not offered by a shell that has no windows", () => {
  expect(signInWith(undefined)).toBeUndefined();
  expect(signInWith({})).toBeUndefined();
});

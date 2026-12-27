// What's taken from a sign-in window (src/signin.ts), and the server's side of opening one.

import { expect, test } from "vite-plus/test";
import { isIn, isProvider, sessionIn, SIGN_IN, workspaceOf } from "../src/signin.ts";

const cookies = (all: Record<string, string>) =>
  Object.entries(all).map(([name, value]) => ({ name, value }));
const NEXT = "__Secure-next-auth.session-token";

test("sign-in: Claude's session, once it's there", () => {
  expect(sessionIn("claude", cookies({ cf_clearance: "x", sessionKey: "" }))).toBeNull();
  expect(sessionIn("claude", cookies({ other: "x", sessionKey: "sk" }))).toStrictEqual({ claudeToken: "sk" });
});

test("sign-in: ChatGPT's session, in one cookie or two, never half of it", () => {
  expect(sessionIn("chatgpt", cookies({ [NEXT]: "a" }))).toStrictEqual({ chatgptSessionToken: "a" });
  expect(sessionIn("chatgpt", cookies({ [`${NEXT}.0`]: "a" }))).toBeNull();
  expect(sessionIn("chatgpt", cookies({ [`${NEXT}.1`]: "b", [`${NEXT}.0`]: "a" }))).toStrictEqual({
    chatgptSession0: "a",
    chatgptSession1: "b",
  });
});

test("sign-in: OpenCode's session waits for the workspace", () => {
  const signedIn = cookies({ "__Host-console_session": "st" });
  expect(sessionIn("opencode", signedIn)).toBeNull();
  expect(sessionIn("opencode", [], "wrk_1")).toBeNull();
  expect(sessionIn("opencode", signedIn, "wrk_1")).toStrictEqual({
    opencodeToken: "st",
    opencodeWorkspaceId: "wrk_1",
  });
});

test("sign-in: the workspace is read from OpenCode's own console addresses only", () => {
  expect(workspaceOf("https://opencode.ai/console/wrk_01AB/go?x=1")).toBe("wrk_01AB");
  expect(workspaceOf("https://opencode.ai/console/org_9")).toBe("org_9");
  for (const url of [
    "https://opencode.ai/console/login",
    "https://opencode.ai/docs/wrk_01AB",
    "https://evil.example/console/wrk_01AB/go",
    "about:blank",
    "",
  ])
    expect(workspaceOf(url), url).toBeNull();
});

test("sign-in: only the providers, each starting on its own site", () => {
  for (const [provider, { site, start }] of Object.entries(SIGN_IN)) {
    expect(isProvider(provider)).toBe(true);
    expect(new URL(start).origin).toBe(site);
  }
  for (const other of ["toString", "", null, 1]) expect(isProvider(other)).toBe(false);
});

test("sign-in: the site is covered once the user is in, not before", () => {
  const oc = cookies({ "__Host-console_session": "st" });
  expect(isIn("claude", [], SIGN_IN.claude.start)).toBe(false);
  expect(isIn("claude", cookies({ sessionKey: "sk" }), SIGN_IN.claude.start)).toBe(true);
  expect(isIn("chatgpt", cookies({ [`${NEXT}.0`]: "a" }), SIGN_IN.chatgpt.start)).toBe(false);
  expect(isIn("opencode", oc, SIGN_IN.opencode.start)).toBe(false);
  expect(isIn("opencode", [], "https://opencode.ai/console")).toBe(false);
  expect(isIn("opencode", oc, "https://accounts.google.com/console")).toBe(false);
  // the workspace may still be missing
  expect(isIn("opencode", oc, "https://opencode.ai/console")).toBe(true);
});

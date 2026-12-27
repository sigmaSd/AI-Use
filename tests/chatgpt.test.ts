import { expect, test } from "vite-plus/test";
import type { RemoteResponse } from "../app/ui/remote.ts";
import {
  ChatGPTAuthError,
  ChatGPTClient,
  type ChatGPTSession,
  rotatedSession,
  sessionCookieHeader,
} from "../app/ui/providers/chatgpt.ts";

/** A provider's answer, as app/ui/remote.ts hands it to the page. */
function jsonResponse(status: number, body: unknown, setCookies: string[] = []): RemoteResponse {
  const res = new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
  return Object.assign(res, { setCookies });
}

function fakeJwt(exp: number): string {
  const payload = btoa(JSON.stringify({ exp })).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  return `header.${payload}.signature`;
}

function urlOf(input: Request | URL | string): string {
  return typeof input === "string" ? input : input.toString();
}

test("reuses a valid access token across usage polls", async () => {
  const now = 10_000_000;
  const accessToken = fakeJwt((now + 60 * 60_000) / 1000);
  let sessionRequests = 0;
  let usageRequests = 0;

  const client = new ChatGPTClient({
    deviceId: "device-test",
    now: () => now,
    fetchFn: (input) => {
      if (urlOf(input).includes("/api/auth/session")) {
        sessionRequests++;
        return Promise.resolve(jsonResponse(200, { accessToken }));
      }
      usageRequests++;
      return Promise.resolve(jsonResponse(200, { plan_type: "plus" }));
    },
  });

  const session = { kind: "single", token: "session-single" } as const;
  await client.fetchUsage(session);
  await client.fetchUsage(session);

  expect(sessionRequests).toBe(1);
  expect(usageRequests).toBe(2);
});

test("refreshes the access token after expiry", async () => {
  let now = 10_000_000;
  let sessionRequests = 0;

  const client = new ChatGPTClient({
    deviceId: "device-test",
    now: () => now,
    fetchFn: (input) => {
      if (urlOf(input).includes("/api/auth/session")) {
        sessionRequests++;
        return Promise.resolve(jsonResponse(200, { accessToken: fakeJwt((now + 60_000) / 1000) }));
      }
      return Promise.resolve(jsonResponse(200, { plan_type: "plus" }));
    },
  });

  const session = { kind: "single", token: "session-single" } as const;
  await client.fetchUsage(session);
  now += 40_000;
  await client.fetchUsage(session);

  expect(sessionRequests).toBe(2);
});

test("refreshes once when the usage token is rejected", async () => {
  const now = 10_000_000;
  let sessionRequests = 0;
  let usageRequests = 0;

  const client = new ChatGPTClient({
    deviceId: "device-test",
    now: () => now,
    fetchFn: (input) => {
      if (urlOf(input).includes("/api/auth/session")) {
        sessionRequests++;
        return Promise.resolve(jsonResponse(200, { accessToken: fakeJwt((now + 60 * 60_000) / 1000) }));
      }
      usageRequests++;
      return Promise.resolve(
        usageRequests === 1
          ? jsonResponse(403, { detail: "expired" })
          : jsonResponse(200, { plan_type: "plus" }),
      );
    },
  });

  const result = await client.fetchUsage({ kind: "split", token0: "session-0", token1: "session-1" });

  expect(result.plan_type).toBe("plus");
  expect(sessionRequests).toBe(2);
  expect(usageRequests).toBe(2);
});

test("surfaces an auth error after the refresh retry also fails", async () => {
  const now = 10_000_000;
  let sessionRequests = 0;
  let usageRequests = 0;

  const client = new ChatGPTClient({
    deviceId: "device-test",
    now: () => now,
    fetchFn: (input) => {
      if (urlOf(input).includes("/api/auth/session")) {
        sessionRequests++;
        return Promise.resolve(jsonResponse(200, { accessToken: fakeJwt((now + 60 * 60_000) / 1000) }));
      }
      usageRequests++;
      return Promise.resolve(jsonResponse(403, { detail: "forbidden" }));
    },
  });

  const refused = client.fetchUsage({ kind: "split", token0: "session-0", token1: "session-1" });
  await expect(refused).rejects.toBeInstanceOf(ChatGPTAuthError);
  await expect(refused).rejects.toThrow("auth failed: 403");

  expect(sessionRequests).toBe(2);
  expect(usageRequests).toBe(2);
});

test("single session sends one un-chunked cookie", async () => {
  const now = 10_000_000;
  const accessToken = fakeJwt((now + 60 * 60_000) / 1000);
  let cookieHeader: string | null = null;

  const client = new ChatGPTClient({
    deviceId: "device-test",
    now: () => now,
    fetchFn: (input, init) => {
      if (urlOf(input).includes("/api/auth/session")) {
        cookieHeader = cookieOf(init);
        return Promise.resolve(jsonResponse(200, { accessToken }));
      }
      return Promise.resolve(jsonResponse(200, { plan_type: "plus" }));
    },
  });

  await client.fetchUsage({ kind: "single", token: "abc123" });

  expect(cookieHeader).toBe("__Secure-next-auth.session-token=abc123");
  expect(sessionCookieHeader({ kind: "single", token: "abc123" })).toBe(
    "__Secure-next-auth.session-token=abc123",
  );
});

test("split session sends both chunked cookies", async () => {
  const now = 10_000_000;
  const accessToken = fakeJwt((now + 60 * 60_000) / 1000);
  let cookieHeader: string | null = null;

  const client = new ChatGPTClient({
    deviceId: "device-test",
    now: () => now,
    fetchFn: (input, init) => {
      if (urlOf(input).includes("/api/auth/session")) {
        cookieHeader = cookieOf(init);
        return Promise.resolve(jsonResponse(200, { accessToken }));
      }
      return Promise.resolve(jsonResponse(200, { plan_type: "plus" }));
    },
  });

  await client.fetchUsage({ kind: "split", token0: "part-0", token1: "part-1" });

  expect(cookieHeader).toBe(
    "__Secure-next-auth.session-token.0=part-0; __Secure-next-auth.session-token.1=part-1",
  );
});

const COOKIE = "__Secure-next-auth.session-token";
const NOW = Date.parse("2026-10-20T12:00:00Z");
const SINGLE: ChatGPTSession = { kind: "single", token: "old" };
const SPLIT: ChatGPTSession = {
  kind: "split",
  token0: "old-0",
  token1: "old-1",
};

test("rotatedSession: picks up a re-issued single cookie", () => {
  expect(
    rotatedSession(
      SINGLE,
      [`${COOKIE}=new; Path=/; Expires=Wed, 18 Nov 2026 12:00:00 GMT; HttpOnly; Secure; SameSite=Lax`],
      NOW,
    ),
  ).toStrictEqual({ kind: "single", token: "new" });
});

test("rotatedSession: picks up re-issued chunks", () => {
  expect(rotatedSession(SPLIT, [`${COOKIE}.0=new-0; Path=/`, `${COOKIE}.1=new-1`], NOW)).toStrictEqual({
    kind: "split",
    token0: "new-0",
    token1: "new-1",
  });
});

test("rotatedSession: switches shape when the old shape is cleared", () => {
  expect(
    rotatedSession(
      SPLIT,
      [`${COOKIE}=new; Path=/`, `${COOKIE}.0=; Path=/; Max-Age=0`, `${COOKIE}.1=; Path=/; Max-Age=0`],
      NOW,
    ),
  ).toStrictEqual({ kind: "single", token: "new" });
  expect(
    rotatedSession(
      SINGLE,
      [`${COOKIE}=; Path=/; Expires=Thu, 01 Jan 1970 00:00:00 GMT`, `${COOKIE}.0=new-0`, `${COOKIE}.1=new-1`],
      NOW,
    ),
  ).toStrictEqual({ kind: "split", token0: "new-0", token1: "new-1" });
});

test("rotatedSession: ignores an unchanged cookie and unrelated ones", () => {
  expect(rotatedSession(SINGLE, [`${COOKIE}=old; Path=/`], NOW)).toBe(null);
  expect(rotatedSession(SPLIT, [`${COOKIE}.0=old-0`, `${COOKIE}.1=old-1`], NOW)).toBe(null);
  expect(
    rotatedSession(
      SINGLE,
      [
        "__Secure-next-auth.callback-url=https%3A%2F%2Fchatgpt.com",
        `${COOKIE}-other=x`,
        "__cf_bm=abc; Expires=Wed, 18 Nov 2026 12:00:00 GMT",
        "garbage",
      ],
      NOW,
    ),
  ).toBe(null);
  expect(rotatedSession(SINGLE, [], NOW)).toBe(null);
});

test("rotatedSession: never replaces a session with a deletion or a partial one", () => {
  // Signed out: nothing usable to switch to.
  expect(rotatedSession(SINGLE, [`${COOKIE}=; Path=/; Max-Age=0`], NOW)).toBe(null);
  expect(rotatedSession(SPLIT, [`${COOKIE}.0=new-0`], NOW)).toBe(null);
  // Three chunks cannot be stored, and two of them would be a broken session.
  expect(rotatedSession(SPLIT, [`${COOKIE}.0=new-0`, `${COOKIE}.1=new-1`, `${COOKIE}.2=new-2`], NOW)).toBe(
    null,
  );
  // Both shapes at once is ambiguous.
  expect(rotatedSession(SINGLE, [`${COOKIE}=new`, `${COOKIE}.0=new-0`, `${COOKIE}.1=new-1`], NOW)).toBe(null);
});

test("rotatedSession: expiry attributes decide deletion, Max-Age first", () => {
  const past = "Expires=Mon, 19 Oct 2026 12:00:00 GMT";
  const future = "Expires=Wed, 21 Oct 2026 12:00:00 GMT";
  expect(rotatedSession(SINGLE, [`${COOKIE}=new; ${past}`], NOW)).toBe(null);
  expect(rotatedSession(SINGLE, [`${COOKIE}=new; ${future}`], NOW)).toStrictEqual({
    kind: "single",
    token: "new",
  });
  expect(rotatedSession(SINGLE, [`${COOKIE}=new; ${future}; Max-Age=0`], NOW)).toBe(null);
  expect(rotatedSession(SINGLE, [`${COOKIE}=new; ${past}; Max-Age=3600`], NOW)).toStrictEqual({
    kind: "single",
    token: "new",
  });
  // A later line for the same cookie wins, as in a browser.
  expect(rotatedSession(SINGLE, [`${COOKIE}=; Max-Age=0`, `${COOKIE}=new`], NOW)).toStrictEqual({
    kind: "single",
    token: "new",
  });
});

function sessionResponse(accessToken: string, setCookies: string[]): RemoteResponse {
  return jsonResponse(200, { accessToken }, setCookies);
}

function cookieOf(init: { headers?: Record<string, string> } | undefined): string {
  return init?.headers?.Cookie ?? "";
}

test("adopts the re-issued session cookie for later refreshes", async () => {
  let now = 10_000_000;
  const sentCookies: string[] = [];
  const rotations: [ChatGPTSession, ChatGPTSession][] = [];

  const client = new ChatGPTClient({
    deviceId: "device-test",
    now: () => now,
    onSessionRotated: (from, to) => rotations.push([from, to]),
    fetchFn: (input, init) => {
      if (urlOf(input).includes("/api/auth/session")) {
        sentCookies.push(cookieOf(init));
        const next = `rotated-${sentCookies.length}`;
        return Promise.resolve(
          sessionResponse(fakeJwt((now + 60_000) / 1000), [`${COOKIE}=${next}; Path=/; HttpOnly; Secure`]),
        );
      }
      return Promise.resolve(jsonResponse(200, { plan_type: "plus" }));
    },
  });

  const original: ChatGPTSession = { kind: "single", token: "pasted" };
  await client.fetchUsage(original);
  expect(rotations).toStrictEqual([[original, { kind: "single", token: "rotated-1" }]]);

  // The caller may still hold the pasted session until its next poll; the
  // cached token is reused and the next refresh sends the rotated cookie.
  await client.fetchUsage(original);
  expect(sentCookies.length).toBe(1);
  now += 40_000;
  await client.fetchUsage(original);
  expect(sentCookies).toStrictEqual([`${COOKIE}=pasted`, `${COOKIE}=rotated-1`]);
  expect(rotations.length).toBe(2);
  expect(rotations[1][1]).toStrictEqual({ kind: "single", token: "rotated-2" });
});

test("follows two rotations inside one poll", async () => {
  const now = 10_000_000;
  const sentCookies: string[] = [];
  let usageRequests = 0;

  const client = new ChatGPTClient({
    deviceId: "device-test",
    now: () => now,
    fetchFn: (input, init) => {
      if (urlOf(input).includes("/api/auth/session")) {
        sentCookies.push(cookieOf(init));
        return Promise.resolve(
          sessionResponse(fakeJwt((now + 60 * 60_000) / 1000), [`${COOKIE}=rotated-${sentCookies.length}`]),
        );
      }
      usageRequests++;
      // First access token rejected: forces a second session exchange.
      return Promise.resolve(
        usageRequests === 1
          ? jsonResponse(401, { detail: "expired" })
          : jsonResponse(200, { plan_type: "plus" }),
      );
    },
  });

  const original: ChatGPTSession = { kind: "single", token: "pasted" };
  await client.fetchUsage(original);
  // Same poll, same stale session object: no third exchange, no old cookie.
  await client.fetchResetCredits(original);
  expect(sentCookies).toStrictEqual([`${COOKIE}=pasted`, `${COOKIE}=rotated-1`]);
});

test("does not rotate when the session exchange fails", async () => {
  let rotated = false;
  const client = new ChatGPTClient({
    deviceId: "device-test",
    onSessionRotated: () => (rotated = true),
    fetchFn: () => {
      return Promise.resolve(jsonResponse(200, {}, [`${COOKIE}=new`]));
    },
  });

  const refused = client.fetchUsage({ kind: "single", token: "pasted" });
  await expect(refused).rejects.toBeInstanceOf(ChatGPTAuthError);
  await expect(refused).rejects.toThrow("no access token");
  expect(rotated).toBe(false);
});

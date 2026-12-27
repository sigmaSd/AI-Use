// Stands in for claude.ai, chatgpt.com and opencode.ai, with invented usage: to try the app, or take its
// screenshots, without anybody's account.
//   node tools/sample-providers.ts [port]     then AIUSE_UPSTREAM=http://127.0.0.1:<port> (src/remote.ts)
// Any session is accepted, except one that contains "expired". The sign-in windows (shell/electron/signin.ts) get a
// page with one button, which signs in.

import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** What each address answers, dates counted from now. */
function answers(now: number): Record<string, unknown> {
  const iso = (ms: number) => new Date(now + ms).toISOString();
  const org = "/claude.ai/api/organizations";
  const jwt = `h.${Buffer.from(JSON.stringify({ exp: Math.round((now + HOUR) / 1000) })).toString("base64url")}.s`;
  return {
    [org]: [{ uuid: "org-sample", name: "Sample" }],
    [`${org}/org-sample/usage`]: {
      five_hour: { utilization: 42, resets_at: iso(2.3 * HOUR) },
      seven_day: { utilization: 67, resets_at: iso(3.2 * DAY) },
      seven_day_opus: null,
      extra_usage: {
        is_enabled: true,
        monthly_limit: 5000,
        used_credits: 1240,
        utilization: 24.8,
        currency: "USD",
        decimal_places: 2,
        disabled_reason: null,
      },
      spend: null,
      iguana_necktie: {
        utilization: 31,
        resets_at: iso(18 * DAY),
        limit_dollars: 250,
        used_dollars: 77.5,
        remaining_dollars: 172.5,
        locked_reason: null,
      },
      cedar_ember: {
        eligible: true,
        ineligible_reason: null,
        cooldown_until: null,
        grants: [
          {
            id: "sample-launch",
            label: "Launch gift: one usage-limit reset",
            resets_total: 1,
            resets_left: 1,
            starts_at: iso(-4 * DAY),
            ends_at: iso(9 * DAY),
            clears: ["five_hour", "seven_day"],
            paused: false,
            usable_now: true,
            use_requires_limit: false,
          },
        ],
      },
      limits: [],
    },
    [`${org}/org-sample/subscription_details`]: {
      status: "active",
      billing_interval: "monthly",
      next_charge_at: iso(12 * DAY),
      next_charge_date: iso(12 * DAY).slice(0, 10),
    },
    [`${org}/org-sample/prepaid/credits`]: { amount: 1850, currency: "USD", balance_credits: 1850 },
    "/chatgpt.com/api/auth/session": { accessToken: jwt },
    "/chatgpt.com/backend-api/wham/usage": {
      account_id: "acc-sample",
      plan_type: "plus",
      rate_limit: {
        allowed: true,
        limit_reached: false,
        primary_window: {
          used_percent: 18,
          limit_window_seconds: 18_000,
          reset_at: (now + 4.1 * HOUR) / 1000,
        },
        secondary_window: {
          used_percent: 88,
          limit_window_seconds: 604_800,
          reset_at: (now + 1.6 * DAY) / 1000,
        },
      },
      credits: { has_credits: false, balance: "0", unlimited: false },
      rate_limit_reset_credits: { available_count: 1, applicable_available_count: 1 },
    },
    "/chatgpt.com/backend-api/wham/rate-limit-reset-credits": {
      available_count: 1,
      credits: [{ id: "r1", status: "available", granted_at: iso(-3 * DAY), expires_at: iso(6 * DAY) }],
    },
    "/chatgpt.com/backend-api/accounts/check/v4-2023-04-27": {
      accounts: {
        "acc-sample": {
          entitlement: {
            has_active_subscription: true,
            subscription_plan: "chatgptplusplan",
            renews_at: iso(21 * DAY),
            billing_period: "monthly",
          },
          last_active_subscription: { will_renew: true },
        },
      },
    },
    "/opencode.ai/console/api/go/status": {
      product: "go",
      cancelAtPeriodEnd: false,
      access: {
        endsAt: iso(16 * DAY),
        cancelAtPeriodEnd: false,
        meters: {
          fiveHour: { resetsAt: iso(1.2 * HOUR), limitMicroCents: "1200000000", usedMicroCents: "660000000" },
          week: { resetsAt: iso(5 * DAY), limitMicroCents: "3000000000", usedMicroCents: "840000000" },
          month: { resetsAt: iso(16 * DAY), limitMicroCents: "6000000000", usedMicroCents: "2220000000" },
        },
      },
    },
  };
}

/** A provider's sign-in, reduced to a button: it leaves the cookies the real one would, then goes where it does. */
function signInPage(host: string, path: string): string {
  const secure = "; Secure; Path=/";
  const next = "__Secure-next-auth.session-token";
  const [cookies, then] = (
    {
      "claude.ai": [["sessionKey=sample-claude"], "/new"],
      "chatgpt.com": [[`${next}.0=sample-0`, `${next}.1=sample-1`], "/"],
      "opencode.ai": [["__Host-console_session=sample-oc"], "/console/wrk_SAMPLE/go"],
    } as Record<string, [string[], string]>
  )[host] ?? [[], "/"];
  // where a sign-in ends: the site's own app, in a colour nobody should see (the sign-in window covers it)
  const app = `<!doctype html><title>Sample app</title><body style="background:#f0f">`;
  if (path === then) return app;
  const click = `${cookies.map((c) => `document.cookie='${c}${secure}'`).join(";")};location.href='${then}'`;
  return `<!doctype html><title>Sample sign-in</title><body style="font:16px sans-serif;text-align:center;padding-top:30vh">
<p>Sample sign-in for ${host}</p><button id="go" onclick="${click}">Sign in</button>`;
}

export async function serveSample(port = 0): Promise<{ origin: string; server: Server }> {
  const server = createServer((req, res) => {
    const path = new URL(req.url ?? "/", "http://sample").pathname;
    const login = /^\/([^/]+)\/(?:login|auth\/login|console\/login|new|console\/wrk_SAMPLE\/go|)$/.exec(path);
    if (login) {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      res.end(signInPage(login[1]!, path.slice(login[1]!.length + 1)));
      return;
    }
    const answer = answers(Date.now())[path];
    const status = (req.headers.cookie ?? "").includes("expired") ? 401 : answer === undefined ? 404 : 200;
    res.writeHead(status, { "content-type": "application/json" });
    res.end(JSON.stringify(status === 200 ? answer : { error: status }));
  });
  await new Promise<void>((done) => server.listen(port, "127.0.0.1", done));
  return { origin: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, server };
}

if (import.meta.main) {
  const { origin } = await serveSample(Number(process.argv[2]) || 0);
  console.log(`AIUSE_UPSTREAM=${origin}`);
}

import { expect, test } from "vite-plus/test";
import {
  chatgptSubscription,
  claudeSubscription,
  opencodeSubscription,
  toIso,
} from "../app/ui/ui/subscription.ts";

const NOW = Date.parse("2026-10-08T12:00:00Z");

// Trimmed from a real `subscription_details` response (Oct 2026).
const claudeActive = {
  plan_ending_before: null,
  plan_ending_at: null,
  next_charge_date: "2026-10-17",
  next_charge_at: "2026-10-17T13:24:14Z",
  status: "active",
  billing_interval: "monthly",
  trial_end_ts: null,
};

test("toIso: ISO, date-only, unix seconds and ms", () => {
  expect(toIso("2026-10-17T13:24:14Z")).toBe("2026-10-17T13:24:14.000Z");
  expect(toIso("2026-10-17")).toBe("2026-10-17T00:00:00.000Z");
  expect(toIso(1792243454)).toBe("2026-10-17T13:24:14.000Z");
  expect(toIso("1792243454000")).toBe("2026-10-17T13:24:14.000Z");
  expect(toIso(null)).toBe(null);
  expect(toIso("nonsense")).toBe(null);
});

test("claudeSubscription: active plan renews on next charge", () => {
  expect(claudeSubscription(claudeActive, NOW)).toStrictEqual({
    kind: "renews",
    at: "2026-10-17T13:24:14.000Z",
    interval: "monthly",
    urgency: "calm",
    warning: null,
  });
});

test("claudeSubscription: cancelled plan ends, urgent when close", () => {
  const v = claudeSubscription(
    {
      ...claudeActive,
      next_charge_at: null,
      plan_ending_at: "2026-10-09T13:24:14Z",
    },
    NOW,
  );
  expect(v?.kind).toBe("ends");
  expect(v?.urgency).toBe("urgent");
});

test("claudeSubscription: past due surfaces a warning", () => {
  const v = claudeSubscription({ ...claudeActive, status: "past_due" }, NOW);
  expect(v?.warning).toBe("Billing status: past due");
});

test("claudeSubscription: no details → null", () => {
  expect(claudeSubscription(null, NOW)).toBe(null);
  expect(claudeSubscription({ status: "active" }, NOW)).toBe(null);
});

// Field set from a real free-account accounts/check entitlement (Oct 2026).
const chatgptFree = {
  entitlement: {
    has_active_subscription: false,
    subscription_plan: "chatgptfreeplan",
    expires_at: null,
    renews_at: null,
    cancels_at: null,
    billing_period: null,
    is_delinquent: false,
    grace_period_end_timestamp: null,
  },
  last_active_subscription: { will_renew: false },
};

test("chatgptSubscription: free account → null", () => {
  expect(chatgptSubscription(chatgptFree, NOW)).toBe(null);
});

test("chatgptSubscription: paid account renews", () => {
  const v = chatgptSubscription(
    {
      entitlement: {
        ...chatgptFree.entitlement,
        has_active_subscription: true,
        renews_at: "2026-11-01T00:00:00Z",
        expires_at: "2026-11-01T00:00:00Z",
        billing_period: "monthly",
      },
      last_active_subscription: { will_renew: true },
    },
    NOW,
  );
  expect(v?.kind).toBe("renews");
  expect(v?.at).toBe("2026-11-01T00:00:00.000Z");
  expect(v?.interval).toBe("monthly");
});

test("chatgptSubscription: won't renew → ends at expiry", () => {
  const v = chatgptSubscription(
    {
      entitlement: {
        ...chatgptFree.entitlement,
        has_active_subscription: true,
        expires_at: "2026-10-13T00:00:00Z",
      },
      last_active_subscription: { will_renew: false },
    },
    NOW,
  );
  expect(v?.kind).toBe("ends");
  expect(v?.urgency).toBe("soon");
});

test("chatgptSubscription: cancels_at wins over renews_at", () => {
  const v = chatgptSubscription(
    {
      entitlement: {
        ...chatgptFree.entitlement,
        has_active_subscription: true,
        renews_at: "2026-11-01T00:00:00Z",
        cancels_at: "2026-11-01T00:00:00Z",
      },
    },
    NOW,
  );
  expect(v?.kind).toBe("ends");
});

const opencodeActive = {
  endsAt: "2026-11-01T00:00:00.000Z",
  cancelAtPeriodEnd: false,
  renewalRetryAt: null,
  renewalAuthorizationRequired: false,
};

test("opencodeSubscription: renews at the end of the paid period", () => {
  expect(opencodeSubscription(opencodeActive, NOW)).toStrictEqual({
    kind: "renews",
    at: "2026-11-01T00:00:00.000Z",
    interval: "monthly",
    urgency: "calm",
    warning: null,
  });
});

test("opencodeSubscription: cancelled plan ends", () => {
  const v = opencodeSubscription({ ...opencodeActive, cancelAtPeriodEnd: true }, NOW);
  expect(v?.kind).toBe("ends");
  expect(v?.at).toBe("2026-11-01T00:00:00.000Z");
});

test("opencodeSubscription: failed renewal warns", () => {
  const v = opencodeSubscription({ ...opencodeActive, renewalRetryAt: "2026-11-02T00:00:00.000Z" }, NOW);
  expect(v?.kind).toBe("renews");
  expect(v?.warning?.startsWith("Renewal payment failed")).toBe(true);
});

test("opencodeSubscription: no period end, nothing to show", () => {
  expect(opencodeSubscription({ ...opencodeActive, endsAt: null }, NOW)).toBe(null);
  expect(opencodeSubscription(null, NOW)).toBe(null);
});

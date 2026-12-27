import { expect, test } from "vite-plus/test";
import { parseOpenCodeUsage } from "../app/ui/providers/opencode.ts";

const NOW = Date.parse("2026-10-24T00:00:00Z");

// ---------- helper: build a /console/api/go/status body ----------
function status(meters: Record<string, unknown>): unknown {
  return {
    subscriberUserId: "usr_test",
    product: "go",
    renewalProduct: "go",
    useBalance: false,
    cancelAtPeriodEnd: false,
    renewalPending: false,
    access: {
      startsAt: "2026-10-01T00:00:00.000Z",
      endsAt: "2026-11-01T00:00:00.000Z",
      cancelAtPeriodEnd: false,
      meters,
    },
  };
}

function meter(used: string, limit: string, resetsAt: string | null) {
  return { resetsAt, limitMicroCents: limit, usedMicroCents: used };
}

// ---------- tests ----------

test("maps fiveHour/week/month meters onto windows", () => {
  const r = parseOpenCodeUsage(
    status({
      fiveHour: meter("180000000", "1200000000", "2026-10-24T04:00:00.000Z"),
      week: meter("180000000", "3000000000", "2026-10-26T00:00:00.000Z"),
      month: meter("180000000", "6000000000", "2026-11-01T00:00:00.000Z"),
    }),
    NOW,
  );

  expect(r.rollingUsage.usagePercent).toBe(15);
  expect(r.rollingUsage.resetInSec).toStrictEqual(4 * 3600);
  expect(r.weeklyUsage.usagePercent).toBe(6);
  expect(r.weeklyUsage.resetInSec).toStrictEqual(2 * 86400);
  expect(r.monthlyUsage.usagePercent).toBe(3);
  expect(r.monthlyUsage.resetInSec).toStrictEqual(8 * 86400);
});

test("five-hour window not started yet has no reset", () => {
  const r = parseOpenCodeUsage(status({ fiveHour: meter("0", "1200000000", null) }), NOW);

  expect(r.rollingUsage.usagePercent).toBe(0);
  expect(r.rollingUsage.resetInSec).toBe(0);
});

test("exhausted meter reads 100, nearly full stays below", () => {
  const r = parseOpenCodeUsage(
    status({
      fiveHour: meter("1200000000", "1200000000", "2026-10-24T01:00:00Z"),
      week: meter("2999999999", "3000000000", "2026-10-26T00:00:00Z"),
    }),
    NOW,
  );

  expect(r.rollingUsage.usagePercent).toBe(100);
  expect(r.weeklyUsage.usagePercent).toBe(99);
});

test("numeric micro-cents and past resets are tolerated", () => {
  const r = parseOpenCodeUsage(
    status({
      month: {
        resetsAt: "2026-10-23T00:00:00Z",
        limitMicroCents: 1000,
        usedMicroCents: 250,
      },
    }),
    NOW,
  );

  expect(r.monthlyUsage.usagePercent).toBe(25);
  expect(r.monthlyUsage.resetInSec).toBe(0);
});

test("missing meters fall back to 0", () => {
  const r = parseOpenCodeUsage(status({}), NOW);

  expect(r.rollingUsage.usagePercent).toBe(0);
  expect(r.weeklyUsage.resetInSec).toBe(0);
});

test("throws when there is no subscription", () => {
  expect(() => parseOpenCodeUsage(null, NOW)).toThrow("no Go subscription found");
});

test("throws when access is paused", () => {
  expect(() => parseOpenCodeUsage({ product: "go", access: null }, NOW)).toThrow("paused");
});

test("carries the paid period end and renewal state", () => {
  const r = parseOpenCodeUsage(status({}), NOW);

  expect(r.subscription).toStrictEqual({
    endsAt: "2026-11-01T00:00:00.000Z",
    cancelAtPeriodEnd: false,
    renewalRetryAt: null,
    renewalAuthorizationRequired: false,
  });
});

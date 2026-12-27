import "./_env.ts";
import { expect, test } from "vite-plus/test";
import { findDollarAllowances, findResetCredits, resetsProbeParams } from "../app/ui/providers/claude.ts";

// Trimmed from a real `/usage?cedar_ember=1` response (Oct 2026).
const usage: Record<string, unknown> = {
  five_hour: { utilization: 30, resets_at: "2026-10-02T20:29:59Z" },
  seven_day: { utilization: 0, resets_at: "2026-10-09T16:59:59Z" },
  seven_day_opus: null,
  nimbus_quill: null,
  iguana_necktie: {
    utilization: 0.0,
    resets_at: "2026-11-05T07:59:00+00:00",
    limit_dollars: 250,
    used_dollars: 0.0,
    remaining_dollars: 250.0,
    locked_reason: null,
  },
  cedar_ember: {
    eligible: true,
    ineligible_reason: null,
    at_limit: false,
    grants: [
      {
        id: "opus55-launch-promax-20260921",
        resets_total: 1,
        resets_left: 1,
        ends_at: "2026-10-22T16:00:00+00:00",
      },
    ],
    cooldown_until: null,
  },
  limits: [{ kind: "session", percent: 30 }],
  spend: null,
};

test("findResetCredits: found by shape, not name", () => {
  expect(findResetCredits(usage)?.key).toBe("cedar_ember");
  const renamed = {
    ...usage,
    cedar_ember: null,
    copper_kite: usage.cedar_ember,
  };
  expect(findResetCredits(renamed)?.key).toBe("copper_kite");
});

test("findResetCredits: eligible account with no grants yet", () => {
  const found = findResetCredits({
    ...usage,
    cedar_ember: { eligible: true, grants: [], cooldown_until: null },
  });
  expect(found?.key).toBe("cedar_ember");
  expect(found?.credits.grants).toStrictEqual([]);
});

test("findResetCredits: absent", () => {
  expect(findResetCredits({ ...usage, cedar_ember: null })).toBe(null);
});

test("resetsProbeParams: every null top-level key", () => {
  expect(resetsProbeParams({ ...usage, cedar_ember: null })).toStrictEqual([
    "seven_day_opus",
    "nimbus_quill",
    "cedar_ember",
    "spend",
  ]);
});

test("findDollarAllowances: found by shape, not name", () => {
  const [a, ...rest] = findDollarAllowances(usage);
  expect(rest).toStrictEqual([]);
  expect(a.key).toBe("iguana_necktie");
  expect(a.limit_dollars).toBe(250);
  expect(a.remaining_dollars).toBe(250);
  const renamed = {
    ...usage,
    iguana_necktie: null,
    brass_thimble: usage.iguana_necktie,
  };
  expect(findDollarAllowances(renamed)[0].key).toBe("brass_thimble");
});

test("findDollarAllowances: skips the main windows and non-dollar ones", () => {
  expect(
    findDollarAllowances({
      five_hour: { utilization: 1, resets_at: "x", limit_dollars: 5 },
      seven_day_opus: { utilization: 1, resets_at: "x", limit_dollars: null },
      tangelo: null,
    }),
  ).toStrictEqual([]);
});

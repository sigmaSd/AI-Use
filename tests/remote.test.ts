import { getDefaultAutoSelectFamilyAttemptTimeout } from "node:net";
import { expect, test } from "vite-plus/test";
import { whyUnreachable } from "../src/remote.ts";

test("requests: an address has time for two lost packets before the next one is tried", () => {
  // the first packet is sent again after 1 second, then after 2 more
  expect(getDefaultAutoSelectFamilyAttemptTimeout()).toBeGreaterThan(3000);
});

test("requests: a site none of whose addresses answered is reported with the first one's reason", () => {
  // as Node gives it: the error for all of them has an empty message
  const all = new AggregateError([
    new Error("connect ETIMEDOUT 192.0.2.1:443"),
    new Error("connect ENETUNREACH 2001:db8::1:443"),
  ]);
  expect(whyUnreachable(new TypeError("fetch failed", { cause: all }))).toBe(
    "connect ETIMEDOUT 192.0.2.1:443",
  );
});

test("requests: one reason is given as it is, and never an empty one", () => {
  const cause = new Error("getaddrinfo ENOTFOUND claude.ai");
  expect(whyUnreachable(new TypeError("fetch failed", { cause }))).toBe("getaddrinfo ENOTFOUND claude.ai");
  expect(whyUnreachable(new DOMException("aborted", "TimeoutError"))).toBe("no answer in time");
  expect(whyUnreachable(new Error(""))).toBe("can't be reached");
});

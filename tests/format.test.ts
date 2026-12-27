import { expect, test } from "vite-plus/test";
import {
  colorVar,
  fmtAgo,
  fmtCountdownCompact,
  fmtCountdownReal,
  fmtMinor,
  fmtMoney,
  fmtTime,
  fmtWindow,
  fmtWindowCompact,
  statusWord,
} from "../app/ui/ui/format.ts";

test("colorVar thresholds", () => {
  expect(colorVar(0)).toBe("var(--green)");
  expect(colorVar(59)).toBe("var(--green)");
  expect(colorVar(60)).toBe("var(--amber)");
  expect(colorVar(89)).toBe("var(--amber)");
  expect(colorVar(90)).toBe("var(--red)");
  expect(colorVar(100)).toBe("var(--red)");
});

test("statusWord thresholds", () => {
  expect(statusWord(0)).toBe("normal");
  expect(statusWord(59)).toBe("normal");
  expect(statusWord(60)).toBe("elevated");
  expect(statusWord(89)).toBe("elevated");
  expect(statusWord(90)).toBe("critical");
});

test("fmtCountdownReal units", () => {
  expect(fmtCountdownReal(0)).toBe("now");
  expect(fmtCountdownReal(-100)).toBe("now");
  expect(fmtCountdownReal(45_000)).toBe("45s");
  expect(fmtCountdownReal(150_000)).toBe("2m 30s");
  expect(fmtCountdownReal(3_700_000)).toBe("1h 1m 40s");
  expect(fmtCountdownReal(90_000_000)).toBe("1d 1h 0m");
});

test("fmtAgo shapes", () => {
  expect(fmtAgo(null)).toBe("--");
  expect(fmtAgo(new Date().toISOString())).toMatch(/^updated \d+s ago$/);
  expect(fmtAgo(new Date(Date.now() - 90_000).toISOString())).toBe("updated 1m ago");
  expect(fmtAgo(new Date(Date.now() - 3_700_000).toISOString())).toBe("updated 1h 1m ago");
});

test("fmtTime returns a non-empty localized string", () => {
  const s = fmtTime("2026-09-15T07:00:00.000Z");
  expect(typeof s).toBe("string");
  expect(s.length > 0 && s !== "Invalid Date").toBe(true);
});

test("fmtMinor minor-unit conversion", () => {
  expect(fmtMinor(12345, 2, "USD")).toBe("$123.45");
  expect(fmtMinor(500, 0, "EUR")).toBe("EUR 500");
  expect(fmtMinor(100, null, undefined)).toBe(" 1.00");
});

test("fmtMoney rounding", () => {
  expect(fmtMoney(10.5, 2, "USD")).toBe("$10.50");
  expect(fmtMoney(10.567, null, "USD")).toBe("$10.57");
  expect(fmtMoney(10.5, 2, "EUR")).toBe("EUR 10.50");
});

test("fmtWindow labels", () => {
  expect(fmtWindow(0)).toBe("usage window");
  expect(fmtWindow(604800)).toBe("1-week window");
  expect(fmtWindow(86400)).toBe("1-day window");
  expect(fmtWindow(3600)).toBe("1-hour window");
  expect(fmtWindow(1800)).toBe("30m 0s window");
});

test("compact countdowns preserve reset boundaries without seconds", () => {
  expect(fmtCountdownCompact(-1)).toBe("now");
  expect(fmtCountdownCompact(0)).toBe("now");
  expect(fmtCountdownCompact(59_999)).toBe("<1m");
  expect(fmtCountdownCompact(60_000)).toBe("1m");
  expect(fmtCountdownCompact(3_700_000)).toBe("1h 1m");
  expect(fmtCountdownCompact(90_000_000)).toBe("1d 1h");
  expect(fmtCountdownCompact(NaN)).toBe("--");
  expect(fmtCountdownCompact(Infinity)).toBe("--");
});

test("compact window names distinguish provider periods", () => {
  expect(fmtWindowCompact(0)).toBe("Usage");
  expect(fmtWindowCompact(18_000)).toBe("5-hour");
  expect(fmtWindowCompact(604_800)).toBe("Weekly");
  expect(fmtWindowCompact(2_592_000)).toBe("Monthly");
  expect(fmtWindowCompact(1_209_600)).toBe("14-day");
  expect(fmtWindowCompact(1800)).toBe("30m");
});

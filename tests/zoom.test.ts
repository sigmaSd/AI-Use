import { expect, test } from "vite-plus/test";
import { autoZoom, clampZoom, stepZoom } from "../app/ui/ui/zoom.ts";

test("autoZoom: 1 up to the base width, 1.5 cap, 0.05 steps", () => {
  expect(autoZoom(0)).toBe(1);
  expect(autoZoom(390)).toBe(1);
  expect(autoZoom(1366)).toBe(1);
  expect(autoZoom(1536)).toBe(1);
  expect(autoZoom(1920)).toBe(1.25);
  expect(autoZoom(2560)).toBe(1.5);
  expect(autoZoom(3840)).toBe(1.5);
});

test("stepZoom: walks the browser-style step list", () => {
  expect(stepZoom(1, 1)).toBe(1.1);
  expect(stepZoom(1.1, 1)).toBe(1.25);
  expect(stepZoom(1.25, -1)).toBe(1.1);
  expect(stepZoom(1.2, 1)).toBe(1.25);
  expect(stepZoom(1.2, -1)).toBe(1.1);
  expect(stepZoom(2, 1)).toBe(2);
  expect(stepZoom(0.8, -1)).toBe(0.8);
});

test("clampZoom: bounds and rounding", () => {
  expect(clampZoom(5)).toBe(2);
  expect(clampZoom(0.1)).toBe(0.8);
  expect(clampZoom(1.234)).toBe(1.23);
});

import { readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vite-plus/test";
import { Saved } from "../src/saved.ts";
import { scratch } from "./_env.ts";

const fresh = () => {
  const file = join(scratch(), "saved.json");
  return { file, saved: new Saved(file) };
};

test("saved: each provider's session is kept on its own, and found again at the next launch", () => {
  const { file, saved } = fresh();
  expect(saved.isNew).toBe(true);
  saved.keep({ claudeToken: "sk-ant-test", chatgptSessionToken: "single-abc" });
  saved.keep({ opencodeToken: "oc-test", opencodeWorkspaceId: "wrk_test" });
  const all = {
    claudeToken: "sk-ant-test",
    chatgptSessionToken: "single-abc",
    opencodeToken: "oc-test",
    opencodeWorkspaceId: "wrk_test",
  };
  expect(saved.tokens).toStrictEqual(all);
  const again = new Saved(file);
  expect(again.isNew).toBe(false);
  expect(again.tokens).toStrictEqual(all);
});

test("saved: ChatGPT's session in two parts is kept as it is", () => {
  const { saved } = fresh();
  saved.keep({ chatgptSession0: "p0", chatgptSession1: "p1" });
  expect(saved.tokens).toStrictEqual({ chatgptSession0: "p0", chatgptSession1: "p1" });
});

test("saved: one shape of ChatGPT's session replaces the other, and half a pair replaces nothing", () => {
  const { saved } = fresh();
  saved.keep({ chatgptSession0: "p0", chatgptSession1: "p1" });
  saved.keep({ chatgptSessionToken: "single-new" });
  expect(saved.tokens).toStrictEqual({ chatgptSessionToken: "single-new" });
  saved.keep({ chatgptSession0: "alone" });
  expect(saved.tokens).toStrictEqual({ chatgptSessionToken: "single-new" });
  saved.keep({ chatgptSession0: "q0", chatgptSession1: "q1" });
  expect(saved.tokens).toStrictEqual({ chatgptSession0: "q0", chatgptSession1: "q1" });
});

test("saved: forgetting one provider leaves the others, and the zoom", () => {
  const { file, saved } = fresh();
  saved.keep({ claudeToken: "sk-ant-test", chatgptSessionToken: "single-abc", opencodeToken: "oc-test" });
  saved.setZoom(1.5);
  saved.forget("chatgpt");
  expect(saved.tokens).toStrictEqual({ claudeToken: "sk-ant-test", opencodeToken: "oc-test" });
  saved.forget("all");
  const again = new Saved(file);
  expect(again.tokens).toStrictEqual({});
  expect(again.zoom).toBe(1.5);
});

test("saved: a zoom the app can't use is refused, null goes back to automatic", () => {
  const { saved } = fresh();
  expect(saved.setZoom(1.25)).toBe(true);
  for (const bad of [0, 9, Number.NaN, "2", undefined]) expect(saved.setZoom(bad)).toBe(false);
  expect(saved.zoom).toBe(1.25);
  expect(saved.setZoom(null)).toBe(true);
  expect(saved.zoom).toBe(null);
});

test("saved: a file that isn't readable starts empty instead of stopping the app", () => {
  const file = join(scratch(), "saved.json");
  writeFileSync(file, "{ half");
  const saved = new Saved(file);
  expect(saved.isNew).toBe(false);
  expect(saved.tokens).toStrictEqual({});
  saved.keep({ claudeToken: "a" });
  expect(JSON.parse(readFileSync(file, "utf8")).tokens).toStrictEqual({ claudeToken: "a" });
});

test.skipIf(process.platform === "win32")("saved: only this user can read the sessions", () => {
  const { file, saved } = fresh();
  saved.keep({ claudeToken: "a" });
  expect(statSync(file).mode & 0o777).toBe(0o600);
});

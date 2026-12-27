import "./_env.ts";
import { expect, test } from "vite-plus/test";
import { normalizeChatGPTSession } from "../app/ui/api.ts";

test("normalizeChatGPTSession: bare single value", () => {
  expect(normalizeChatGPTSession("abc")).toStrictEqual({ single: "abc" });
});

test("normalizeChatGPTSession: prefixed single value", () => {
  expect(normalizeChatGPTSession("__Secure-next-auth.session-token=abc;")).toStrictEqual({ single: "abc" });
});

test("normalizeChatGPTSession: bare .0 in first field, .1 in second", () => {
  expect(normalizeChatGPTSession("p0", undefined, "p1")).toStrictEqual({ part0: "p0", part1: "p1" });
});

test("normalizeChatGPTSession: prefixed .0 in the single field", () => {
  expect(
    normalizeChatGPTSession(
      "__Secure-next-auth.session-token.0=p0",
      undefined,
      "__Secure-next-auth.session-token.1=p1",
    ),
  ).toStrictEqual({ part0: "p0", part1: "p1" });
});

test("normalizeChatGPTSession: whole cookie string pasted", () => {
  expect(
    normalizeChatGPTSession(
      "foo=bar; __Secure-next-auth.session-token.0=p0; " + "__Secure-next-auth.session-token.1=p1; baz=qux",
    ),
  ).toStrictEqual({ part0: "p0", part1: "p1" });
});

test("normalizeChatGPTSession: lone .0 stays incomplete", () => {
  expect(normalizeChatGPTSession("__Secure-next-auth.session-token.0=p0")).toStrictEqual({ part0: "p0" });
});

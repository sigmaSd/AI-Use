import "./_env.ts";
import { expect, test } from "vite-plus/test";
import { persistRotatedChatGPTSession } from "../app/ui/poll.ts";
import {
  clearChatGPTSession,
  getChatGPTSession,
  setChatGPTSessionSingle,
  setChatGPTSessionSplit,
} from "../app/ui/store.ts";

test("persistRotatedChatGPTSession: replaces the stored session", () => {
  try {
    setChatGPTSessionSingle("old");
    persistRotatedChatGPTSession({ kind: "single", token: "old" }, { kind: "single", token: "new" });
    expect(getChatGPTSession()).toStrictEqual({ kind: "single", token: "new" });

    // Shape changes replace the other shape's keys too.
    persistRotatedChatGPTSession(
      { kind: "single", token: "new" },
      { kind: "split", token0: "p0", token1: "p1" },
    );
    expect(getChatGPTSession()).toStrictEqual({
      kind: "split",
      token0: "p0",
      token1: "p1",
    });
  } finally {
    clearChatGPTSession();
  }
});

test("persistRotatedChatGPTSession: a reconnect during the refresh wins", () => {
  try {
    setChatGPTSessionSplit("pasted-0", "pasted-1");
    persistRotatedChatGPTSession(
      { kind: "single", token: "old" },
      { kind: "single", token: "rotated-from-old" },
    );
    expect(getChatGPTSession()).toStrictEqual({
      kind: "split",
      token0: "pasted-0",
      token1: "pasted-1",
    });

    // Disconnected meanwhile: stays disconnected.
    clearChatGPTSession();
    persistRotatedChatGPTSession(
      { kind: "single", token: "old" },
      { kind: "single", token: "rotated-from-old" },
    );
    expect(getChatGPTSession()).toBe(null);
  } finally {
    clearChatGPTSession();
  }
});

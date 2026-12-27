import { setTimeout as wait } from "node:timers/promises";
import { expect, test } from "vite-plus/test";
import { Pairing } from "../src/pairing.ts";

const CODE = "test-code-12345678";
const here = { address: () => "127.0.0.1" };

test("sharing: a code gives the sessions once, then its address is closed", async () => {
  const pairing = new Pairing(here);
  const url = await pairing.publish(CODE, '{"claudeToken":"a"}');
  expect(url).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/pair\/test-code-12345678$/);
  expect(pairing.waiting(CODE)).toBe(true);

  const other = await fetch(url!.replace(CODE, "another-code-123456"));
  expect(other.status).toBe(404);
  expect((await fetch(url!, { method: "POST" })).status).toBe(404);
  expect(pairing.waiting(CODE)).toBe(true);

  const taken = await fetch(url!);
  expect(await taken.json()).toStrictEqual({ claudeToken: "a" });
  expect(pairing.waiting(CODE)).toBe(false);
  // used up: nothing listens any more
  await expect
    .poll(() =>
      fetch(url!).then(
        () => "answers",
        () => "closed",
      ),
    )
    .toBe("closed");
  await pairing.close();
});

test("sharing: a code nobody takes expires", async () => {
  const pairing = new Pairing({ ...here, ttl: 40 });
  const url = await pairing.publish(CODE, "{}");
  await wait(120);
  expect(pairing.waiting(CODE)).toBe(false);
  await expect(fetch(url!)).rejects.toThrow();
  // and a new one opens a new address
  expect(await pairing.publish(CODE, "{}")).toBeTruthy();
  await pairing.close();
});

test("sharing: two codes at once, taking one leaves the other", async () => {
  const pairing = new Pairing(here);
  const [a, b] = await Promise.all([pairing.publish(`${CODE}-a`, "1"), pairing.publish(`${CODE}-b`, "2")]);
  expect(await (await fetch(a!)).text()).toBe("1");
  expect(await (await fetch(b!)).text()).toBe("2");
  await pairing.close();
});

test("sharing: without a network there is no code, and closing twice is fine", async () => {
  const pairing = new Pairing({ address: () => null });
  expect(await pairing.publish(CODE, "{}")).toBe(null);
  expect(pairing.waiting(CODE)).toBe(false);
  await pairing.close();
  await pairing.close();
});

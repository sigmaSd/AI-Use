// The app's server as its page uses it: who gets in, what it asks the providers, and what it refuses to ask.

import { mkdirSync, writeFileSync } from "node:fs";
import { createServer, type IncomingMessage, request, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { afterAll, beforeAll, expect, test } from "vite-plus/test";
import { cookieName } from "../src/guard.ts";
import { Pairing } from "../src/pairing.ts";
import { keptPort } from "../src/port.ts";
import { getRemote, isPrivate, isShareUrl } from "../src/remote.ts";
import { Saved } from "../src/saved.ts";
import { serve, type Served } from "../src/server.ts";
import { scratch } from "./_env.ts";

const SECRET = "s".repeat(32);
let app: Served, provider: Server, upstream: string, port: number, saved: Saved, got: IncomingMessage;
let asked = 0;

beforeAll(async () => {
  provider = createServer((req, res) => {
    asked++;
    got = req;
    if (req.url === "/claude.ai/moved") return res.writeHead(302, { location: "/claude.ai/login" }).end();
    if (req.url === "/claude.ai/gone") return req.socket.destroy();
    if (req.url === "/claude.ai/silent") return;
    res.writeHead(req.url === "/claude.ai/refused" ? 403 : 200, "Très bien".normalize("NFD").slice(0, 2), {
      "content-type": "application/json",
      "set-cookie": ["a=1; Path=/", "b=é%; HttpOnly"].map((c) => Buffer.from(c).toString("latin1")),
    });
    res.end('{"ok":"é"}');
  });
  await new Promise<void>((done) => provider.listen(0, "127.0.0.1", done));
  upstream = `http://127.0.0.1:${(provider.address() as AddressInfo).port}`;
  const folder = scratch();
  const ui = join(folder, "ui");
  mkdirSync(join(ui, "assets"), { recursive: true });
  writeFileSync(join(ui, "index.html"), "<!doctype html><title>page</title>");
  writeFileSync(join(ui, "assets", "a-1.js"), "1");
  writeFileSync(join(folder, "outside.txt"), "private");
  port = await keptPort(join(folder, "port"));
  saved = new Saved(join(folder, "saved.json"));
  app = await serve({
    ui,
    port,
    secret: SECRET,
    saved,
    upstream,
    pairing: new Pairing({ address: () => "127.0.0.1" }),
    signIn: async (provider) => (provider === "claude" ? { claudeToken: "signed-in" } : null),
  });
});
afterAll(async () => {
  await app.close();
  provider.closeAllConnections();
  provider.close();
});

/** A raw request: fetch won't send Host, Origin or a path with "..". */
function ask(path: string, { method = "GET", body = "", ...headers }: Record<string, string> = {}) {
  return new Promise<{ status: number; headers: IncomingMessage["headers"]; text: string }>(
    (done, reject) => {
      const req = request(
        {
          host: "127.0.0.1",
          port,
          path,
          method,
          headers: { cookie: `${cookieName(port)}=${SECRET}`, ...headers },
        },
        (res) => {
          const chunks: Buffer[] = [];
          res.on("data", (c: Buffer) => chunks.push(c));
          res.on("end", () =>
            done({ status: res.statusCode!, headers: res.headers, text: Buffer.concat(chunks).toString() }),
          );
        },
      );
      req.on("error", reject);
      req.end(body);
    },
  );
}
const post = (path: string, body: unknown) => ask(path, { method: "POST", body: JSON.stringify(body) });

test("server: nothing is answered without this launch's secret", async () => {
  for (const path of ["/", "/api/tokens"]) {
    expect((await ask(path, { cookie: "" })).status).toBe(403);
    expect((await ask(path, { cookie: `${cookieName(port)}=${"x".repeat(32)}` })).status).toBe(403);
  }
  expect((await ask("/api/tokens")).status).toBe(200);
});

test("server: the secret in the address becomes a cookie, and leaves the address", async () => {
  const res = await ask(`/?k=${SECRET}`, { cookie: "" });
  expect(res.status).toBe(303);
  expect(res.headers.location).toBe("/");
  expect(res.headers["set-cookie"]![0]).toMatch(/HttpOnly; SameSite=Strict$/);
  expect((await ask("/?k=wrong", { cookie: "" })).status).toBe(403);
});

test("server: a website can't reach it under a name of its own, nor write from another origin", async () => {
  expect((await ask("/api/tokens", { host: `evil.example:${port}` })).status).toBe(403);
  expect((await ask("/api/tokens", { origin: "https://evil.example" })).status).toBe(403);
  expect(
    (await ask("/api/tokens?provider=all", { method: "DELETE", "sec-fetch-site": "cross-site" })).status,
  ).toBe(403);
});

test("server: the page comes with its policy, and nothing outside its folder is served", async () => {
  const page = await ask("/");
  expect(page.text).toContain("<title>page</title>");
  expect(page.headers["content-security-policy"]).toContain("default-src 'self'");
  expect((await ask("/assets/a-1.js")).headers["cache-control"]).toContain("immutable");
  for (const path of ["/../outside.txt", "/%2e%2e/outside.txt", "/..%2foutside.txt", "/assets", "/nothing"])
    expect((await ask(path)).status, path).toBe(404);
});

test("requests: the headers a page can't set are sent once, as given", async () => {
  const headers = {
    Cookie: "sessionKey=abc",
    "User-Agent": "Mozilla/5.0 test",
    Referer: "https://claude.ai/",
    "Sec-Fetch-Dest": "empty",
    "Sec-Fetch-Mode": "cors",
    "Sec-Fetch-Site": "same-origin",
    "x-org-id": "wrk_1",
  };
  const res = await post("/api/fetch", { url: "https://claude.ai/api/x?y=1", headers });
  expect(res.status).toBe(200);
  expect(res.text).toBe('{"ok":"é"}');
  expect(got.url).toBe("/claude.ai/api/x?y=1");
  expect(got.method).toBe("GET");
  for (const [name, value] of Object.entries(headers))
    expect(got.headersDistinct[name.toLowerCase()], name).toStrictEqual([value]);
  const about = JSON.parse(decodeURIComponent(res.headers["x-remote"] as string));
  expect(about.status).toBe(200);
  expect(about.setCookies).toHaveLength(2);
  expect(about.setCookies[0]).toBe("a=1; Path=/");
  // the provider's cookies are the page's to read, not the window's to keep
  expect(res.headers["set-cookie"]).toBeUndefined();
});

test("requests: a refusal and a redirect reach the page as the provider gave them", async () => {
  const refused = await post("/api/fetch", { url: "https://claude.ai/refused" });
  expect(JSON.parse(decodeURIComponent(refused.headers["x-remote"] as string)).status).toBe(403);
  const moved = await post("/api/fetch", { url: "https://claude.ai/moved" });
  expect(JSON.parse(decodeURIComponent(moved.headers["x-remote"] as string)).url).toMatch(/\/login$/);
});

test("requests: only the providers, over https", async () => {
  const before = asked;
  for (const url of [
    "http://claude.ai/",
    "https://claude.ai:8443/",
    "https://claude.ai.evil.example/",
    "https://evil.example/",
    "https://sub.chatgpt.com/",
    "http://127.0.0.1:80/pair/abcdefgh12345678",
    "http://8.8.8.8/pair/abcdefgh12345678",
    "http://192.168.1.2/other",
    "file:///etc/passwd",
    "nonsense",
  ])
    expect((await post("/api/fetch", { url })).status, url).toBe(400);
  expect(asked).toBe(before);
});

test("requests: a provider that can't be reached, or never answers, is said so", async () => {
  const gone = await post("/api/fetch", { url: "https://claude.ai/gone" });
  expect(gone.status).toBe(502);
  expect(JSON.parse(gone.text).unreachable).toMatch(/^claude\.ai: /);
  await expect(getRemote("https://claude.ai/silent", {}, { upstream, timeout: 50 })).rejects.toThrow(
    /timeout/i,
  );
});

test("requests: which addresses are on the user's own network", () => {
  for (const host of ["10.0.0.4", "172.16.0.1", "172.31.255.1", "192.168.1.20"])
    expect(isPrivate(host)).toBe(true);
  for (const host of ["172.32.0.1", "192.169.1.1", "127.0.0.1", "example.com"])
    expect(isPrivate(host)).toBe(false);
  expect(isShareUrl(new URL("http://192.168.1.20:4000/pair/abc"))).toBe(true);
  expect(isShareUrl(new URL("https://192.168.1.20:4000/pair/abc"))).toBe(false);
});

test("sessions: kept, given back and forgotten through the server", async () => {
  expect((await post("/api/tokens", { claudeToken: "a", other: "b" })).status).toBe(200);
  expect(JSON.parse((await ask("/api/tokens")).text)).toStrictEqual({ claudeToken: "a" });
  expect((await ask("/api/tokens?provider=nobody", { method: "DELETE" })).status).toBe(400);
  expect((await ask("/api/tokens?provider=claude", { method: "DELETE" })).status).toBe(200);
  expect(saved.tokens).toStrictEqual({});
});

test("sign-in: the page gets the session, or null when the window was closed", async () => {
  const signIn = async (provider: string) => post("/api/signin", { provider });
  expect(JSON.parse((await signIn("claude")).text)).toStrictEqual({ tokens: { claudeToken: "signed-in" } });
  expect(JSON.parse((await signIn("chatgpt")).text)).toStrictEqual({ tokens: null });
  expect((await signIn("evil.example")).status).toBe(400);
  expect(JSON.parse((await ask("/api/signin")).text)).toStrictEqual({ available: true });
});

test("zoom: kept through the server", async () => {
  expect((await ask("/api/zoom", { method: "PUT", body: '{"zoom":1.5}' })).status).toBe(200);
  expect(JSON.parse((await ask("/api/zoom")).text)).toStrictEqual({ zoom: 1.5 });
  expect((await ask("/api/zoom", { method: "PUT", body: '{"zoom":40}' })).status).toBe(400);
});

test("sharing: only sessions are published, and the page sees when they're taken", async () => {
  const code = "abcdefgh12345678";
  const res = await post("/api/pair/publish", { code, payload: { claudeToken: "a", other: "b" } });
  const { url } = JSON.parse(res.text) as { url: string };
  const waiting = async () => JSON.parse((await ask(`/api/pair/status/${code}`)).text).waiting as boolean;
  expect(await waiting()).toBe(true);
  expect(await (await fetch(url)).json()).toStrictEqual({ claudeToken: "a" });
  expect(await waiting()).toBe(false);
  expect((await post("/api/pair/publish", { code: "short", payload: {} })).status).toBe(400);
});

test("server: a bad request or an unknown address is refused, not a crash", async () => {
  expect((await ask("/api/tokens", { method: "POST", body: "{" })).status).toBe(400);
  expect((await ask("/api/tokens", { method: "POST", body: "[]" })).status).toBe(400);
  expect((await ask("/api/nothing")).status).toBe(404);
  expect(JSON.parse((await ask("/api/update")).text)).toStrictEqual({ update: null });
});

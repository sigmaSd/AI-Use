// The app's local server, the same on the computer (shell/electron/main.ts) and on the phone
// (shell/android/main.ts): it serves the built page and does what a page can't. The page itself decides what to ask
// the providers and when (app/ui/poll.ts, app/ui/providers/).
//   POST   /api/fetch               a request to a provider, made from here (src/remote.ts)
//   GET    /api/tokens              the saved sessions (src/saved.ts), to restore the page's copy
//   POST   /api/tokens              keep these sessions
//   DELETE /api/tokens?provider=    forget a provider's, or "all"
//   POST   /api/signin              open a provider's sign-in window, answered with the session when it closes
//                                   (shell/electron/signin.ts, shell/android/signin.ts)
//   GET    /api/signin              whether this app can open one
//   GET    /api/zoom, PUT           the chosen zoom, null when automatic
//   POST   /api/pair/publish        share the sessions with a phone (src/pairing.ts)
//   GET    /api/pair/status/<code>  whether the phone has taken them
//   GET    /api/update, POST        a new version waiting, and getting it (shell/electron/updates.ts)
// On 127.0.0.1 only, and behind src/guard.ts: nothing but the app's own window gets an answer.

import { createReadStream, existsSync, statSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { extname, join, resolve, sep } from "node:path";
import { CSP, guard } from "./guard.ts";
import { Pairing } from "./pairing.ts";
import { getRemote, NotAllowed } from "./remote.ts";
import type { Saved } from "./saved.ts";
import { isProvider } from "./signin.ts";
import { pickTokens, type Provider, type TokenFields } from "./tokens.ts";

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".woff2": "font/woff2",
};

const MAX_BODY = 1024 * 1024;
const CODE = /^[A-Za-z0-9_-]{16,64}$/;
const PROVIDERS = ["claude", "chatgpt", "opencode", "all"];

/** A new version: `ready` is downloaded and installs on restart; `out` has to be downloaded by the user. */
export interface Update {
  version: string;
  kind: "ready" | "out";
}

export interface ServerOptions {
  /** The built page's folder (app/ui/dist). */
  ui: string;
  port: number;
  secret: string;
  saved: Saved;
  /** Answers in the providers' place (tests, sample data). */
  upstream?: string | undefined;
  pairing?: Pairing;
  /** Has the user sign in to a provider: the session, or null when they gave up. */
  signIn?: (provider: Provider) => Promise<TokenFields | null>;
  update?: { state(): Update | null; get(): void };
}

class BadRequest extends Error {}

function send(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" });
  res.end(JSON.stringify(body));
}

async function readJson(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > MAX_BODY) throw new BadRequest("too large");
    chunks.push(chunk);
  }
  let body: unknown;
  try {
    body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new BadRequest("not JSON");
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new BadRequest("bad request");
  return body as Record<string, unknown>;
}

/** Ask a provider for the page. Its Set-Cookie lines come back as one JSON header: a page never sees the real one. */
async function remote(req: IncomingMessage, res: ServerResponse, upstream?: string) {
  const { url, headers } = await readJson(req);
  if (typeof url !== "string") throw new BadRequest("no address");
  const sent: Record<string, string> = {};
  for (const [name, value] of Object.entries(headers ?? {}))
    if (typeof value === "string") sent[name] = value;
  let answer;
  try {
    answer = await getRemote(url, sent, { upstream });
  } catch (e) {
    if (e instanceof NotAllowed) throw new BadRequest(e.message);
    const { name, message, cause } = e as Error;
    const why = name === "TimeoutError" ? "no answer in time" : ((cause as Error)?.message ?? message);
    return send(res, 502, { unreachable: `${URL.parse(url)?.hostname}: ${why}` });
  }
  res.writeHead(200, {
    "content-type": answer.contentType,
    "cache-control": "no-store",
    "x-remote": encodeURIComponent(
      JSON.stringify({
        status: answer.status,
        statusText: answer.statusText,
        url: answer.url,
        setCookies: answer.setCookies,
      }),
    ),
  });
  res.end(answer.body);
}

async function api(
  o: ServerOptions & { pairing: Pairing },
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
) {
  const route = `${req.method} ${url.pathname}`;
  switch (route) {
    case "POST /api/fetch":
      return remote(req, res, o.upstream);
    case "GET /api/tokens":
      return send(res, 200, o.saved.tokens);
    case "POST /api/tokens":
      o.saved.keep(pickTokens(await readJson(req)));
      return send(res, 200, { ok: true });
    case "DELETE /api/tokens": {
      const provider = url.searchParams.get("provider") ?? "";
      if (!PROVIDERS.includes(provider)) throw new BadRequest("unknown provider");
      o.saved.forget(provider as Provider | "all");
      return send(res, 200, { ok: true });
    }
    case "GET /api/signin":
      return send(res, 200, { available: !!o.signIn });
    case "POST /api/signin": {
      const { provider } = await readJson(req);
      if (!isProvider(provider)) throw new BadRequest("unknown provider");
      if (!o.signIn) return send(res, 404, { error: "No sign-in window here." });
      return send(res, 200, { tokens: await o.signIn(provider) });
    }
    case "GET /api/zoom":
      return send(res, 200, { zoom: o.saved.zoom });
    case "PUT /api/zoom":
      if (!o.saved.setZoom((await readJson(req)).zoom)) throw new BadRequest("bad zoom");
      return send(res, 200, { ok: true });
    case "POST /api/pair/publish": {
      const { code, payload } = await readJson(req);
      if (typeof code !== "string" || !CODE.test(code)) throw new BadRequest("bad code");
      const address = await o.pairing.publish(code, JSON.stringify(pickTokens(payload)));
      if (!address) return send(res, 503, { error: "This computer isn't on a network." });
      return send(res, 200, { url: address });
    }
    case "GET /api/update":
      return send(res, 200, { update: o.update?.state() ?? null });
    case "POST /api/update":
      o.update?.get();
      return send(res, 200, { ok: true });
  }
  const status = "GET /api/pair/status/";
  if (route.startsWith(status))
    return send(res, 200, { waiting: o.pairing.waiting(route.slice(status.length)) });
  return send(res, 404, { error: "No such API." });
}

function serveFile(res: ServerResponse, ui: string, path: string) {
  const root = resolve(ui);
  const file = join(root, path === "/" ? "index.html" : path);
  if (!file.startsWith(root + sep) || !existsSync(file) || !statSync(file).isFile()) {
    res.writeHead(404, { "content-type": "text/plain" });
    res.end("not found");
    return;
  }
  res.writeHead(200, {
    "content-type": TYPES[extname(file)] ?? "application/octet-stream",
    // built files carry a hash of their content in their name
    "cache-control": path.startsWith("/assets/") ? "public, max-age=31536000, immutable" : "no-cache",
    "content-security-policy": CSP,
    "x-content-type-options": "nosniff",
  });
  createReadStream(file).pipe(res);
}

export interface Served {
  /** http://127.0.0.1:<port> */
  origin: string;
  close(): Promise<void>;
}

export async function serve(options: ServerOptions): Promise<Served> {
  const o = { ...options, pairing: options.pairing ?? new Pairing() };
  const server = createServer((req, res) => {
    const refused = guard(req, o.secret, o.port);
    if (refused) {
      res.writeHead(refused.status, refused.headers);
      res.end(refused.body);
      return;
    }
    const url = new URL(req.url ?? "/", "http://app");
    if (!url.pathname.startsWith("/api/")) return serveFile(res, o.ui, url.pathname);
    api(o, req, res, url).catch((e: Error) => {
      if (!(e instanceof BadRequest)) console.error(e);
      if (res.headersSent) res.destroy();
      else send(res, e instanceof BadRequest ? 400 : 500, { error: e.message });
    });
  });
  await new Promise<void>((done, reject) => {
    server.once("error", reject);
    server.listen(o.port, "127.0.0.1", done);
  });
  return {
    origin: `http://127.0.0.1:${o.port}`,
    async close() {
      const closed = new Promise<void>((done) => server.close(() => done()));
      server.closeAllConnections();
      await Promise.all([closed, o.pairing.close()]);
    },
  };
}

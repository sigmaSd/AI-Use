// "Share to phone": the QR code holds an address on this computer, and the sessions travel over it once, when the
// phone asks. A photo of the code is worth nothing once it has been used, or two minutes later.
//
// This is the only listener the local network can reach, and it is there only while a code waits: opened by
// `publish`, closed once the last code is taken or has expired. The page asks how a code is doing through its own
// server (src/server.ts), not here.

import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { networkInterfaces } from "node:os";

const TTL_MS = 2 * 60_000;

/** Interfaces with real addresses that a phone on the same Wi-Fi never reaches this computer by. */
const SKIP = /^(docker|br-|veth|virbr|tailscale|tun|tap|vmnet|vbox)/;
const PRIVATE = /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/;

function lanAddress(): string | null {
  const found = Object.entries(networkInterfaces())
    .filter(([name]) => !SKIP.test(name))
    .flatMap(([, addresses]) => addresses ?? [])
    .filter((a) => a.family === "IPv4" && !a.internal)
    .map((a) => a.address);
  return found.find((a) => PRIVATE.test(a)) ?? found[0] ?? null;
}

export class Pairing {
  readonly #waiting = new Map<string, { payload: string; expiry: NodeJS.Timeout }>();
  readonly #address: () => string | null;
  readonly #ttl: number;
  #server: Promise<{ server: Server; origin: string }> | null = null;

  constructor({ address = lanAddress, ttl = TTL_MS }: { address?: () => string | null; ttl?: number } = {}) {
    this.#address = address;
    this.#ttl = ttl;
  }

  /** The address where `payload` can be fetched once; null when this computer is on no network. */
  async publish(code: string, payload: string): Promise<string | null> {
    this.#server ??= this.#open();
    const opening = this.#server;
    // kept before listening, so that a code that ends meanwhile doesn't close the listener under this one
    this.#drop(code);
    this.#waiting.set(code, { payload, expiry: setTimeout(() => this.#end(code), this.#ttl) });
    try {
      return `${(await opening).origin}/pair/${code}`;
    } catch (e) {
      this.#drop(code);
      if (this.#server === opening) this.#server = null;
      if (e instanceof NoNetwork) return null;
      throw e;
    }
  }

  /** Still waiting for the phone? */
  waiting(code: string): boolean {
    return this.#waiting.has(code);
  }

  async close() {
    for (const code of this.#waiting.keys()) this.#drop(code);
    await this.#stop();
  }

  #drop(code: string) {
    clearTimeout(this.#waiting.get(code)?.expiry);
    this.#waiting.delete(code);
  }

  #end(code: string) {
    this.#drop(code);
    if (!this.#waiting.size) void this.#stop();
  }

  async #stop() {
    const opened = this.#server;
    this.#server = null;
    const server = (await opened?.catch(() => null))?.server;
    // waits for the answers being sent
    if (server) await new Promise<void>((resolve) => server.close(() => resolve()));
  }

  async #open() {
    const address = this.#address();
    if (!address) throw new NoNetwork();
    const server = createServer((req, res) => {
      const code = /^\/pair\/([A-Za-z0-9_-]+)$/.exec(req.url ?? "")?.[1] ?? "";
      const entry = req.method === "GET" ? this.#waiting.get(code) : undefined;
      if (!entry) {
        res.writeHead(404, { "content-type": "text/plain", connection: "close" });
        res.end("not found or expired");
        return;
      }
      this.#drop(code); // once only
      res.writeHead(200, {
        "content-type": "application/json",
        "cache-control": "no-store",
        connection: "close",
      });
      res.end(entry.payload, () => this.#end(code));
    });
    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(0, address, resolve);
    });
    return { server, origin: `http://${address}:${(server.address() as AddressInfo).port}` };
  }
}

class NoNetwork extends Error {}

// What the app keeps from one launch to the next, in one file of its data folder: the connected sessions and the
// chosen zoom. The page has its own copy of the sessions (app/ui/store.ts), but a page's storage belongs to its
// address, port included: when the kept port is taken (src/port.ts) that copy is gone, and this one restores it.
//
// The sessions sign in to the user's accounts: the file is readable by this user only, and written whole beside the
// old one then renamed, so a crash never leaves half of one (ChatGPT's session changes as it is used, and the
// previous one stops working).

import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { pickTokens, type Provider, type TokenFields } from "./tokens.ts";

const FIELDS_OF: Record<Provider, (keyof TokenFields)[]> = {
  claude: ["claudeToken"],
  chatgpt: ["chatgptSessionToken", "chatgptSession0", "chatgptSession1"],
  opencode: ["opencodeToken", "opencodeWorkspaceId"],
};

export const MIN_ZOOM = 0.5;
export const MAX_ZOOM = 3;

export class Saved {
  readonly #file: string;
  #tokens: TokenFields = {};
  #zoom: number | null = null;
  /** No file yet: this is the first launch. */
  readonly isNew: boolean;

  constructor(file: string) {
    this.#file = file;
    let text: string;
    try {
      text = readFileSync(file, "utf8");
    } catch (e) {
      // only "no file" is a first launch: one that can't be read is not to be written over
      if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
      this.isNew = true;
      return;
    }
    this.isNew = false;
    try {
      const saved = JSON.parse(text) as { tokens?: unknown; zoom?: unknown };
      this.#tokens = pickTokens(saved.tokens);
      if (validZoom(saved.zoom)) this.#zoom = saved.zoom;
    } catch (e) {
      console.warn(`${file} isn't readable, starting without it: ${(e as Error).message}`);
    }
  }

  get tokens(): TokenFields {
    return { ...this.#tokens };
  }

  get zoom(): number | null {
    return this.#zoom;
  }

  /** Keep the sessions in `patch`; the providers it doesn't name stay as they are. */
  keep(patch: TokenFields) {
    const given = pickTokens(patch);
    // ChatGPT's session is one cookie or a pair, never both, and never half a pair
    const single = given.chatgptSessionToken;
    const pair = !single && given.chatgptSession0 && given.chatgptSession1;
    if (single || pair) this.#drop("chatgpt");
    if (!pair) {
      delete given.chatgptSession0;
      delete given.chatgptSession1;
    }
    Object.assign(this.#tokens, given);
    this.#write();
  }

  forget(provider: Provider | "all") {
    for (const p of provider === "all" ? (Object.keys(FIELDS_OF) as Provider[]) : [provider]) this.#drop(p);
    this.#write();
  }

  /** null: back to the automatic level. False when `zoom` isn't one the app can use. */
  setZoom(zoom: unknown): boolean {
    if (zoom !== null && !validZoom(zoom)) return false;
    this.#zoom = zoom;
    this.#write();
    return true;
  }

  #drop(provider: Provider) {
    for (const field of FIELDS_OF[provider]) delete this.#tokens[field];
  }

  #write() {
    mkdirSync(dirname(this.#file), { recursive: true });
    const next = `${this.#file}.new`;
    writeFileSync(next, `${JSON.stringify({ tokens: this.#tokens, zoom: this.#zoom }, null, 2)}\n`, {
      mode: 0o600,
    });
    renameSync(next, this.#file);
  }
}

const validZoom = (z: unknown): z is number => typeof z === "number" && z >= MIN_ZOOM && z <= MAX_ZOOM;

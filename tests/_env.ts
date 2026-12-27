// Imported first by the tests that keep something: a scratch folder of their own (never the real sessions), and the
// page's localStorage, which Node doesn't have.

import { mkdirSync, mkdtempSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../node_modules/.cache/aiuse-tests/", import.meta.url));
mkdirSync(root, { recursive: true });

/** A new empty folder. */
export const scratch = () => mkdtempSync(join(root, "t-"));

const kept = new Map<string, string>();
Object.defineProperty(globalThis, "localStorage", {
  configurable: true,
  value: {
    getItem: (k: string) => kept.get(k) ?? null,
    setItem: (k: string, v: string) => void kept.set(k, String(v)),
    removeItem: (k: string) => void kept.delete(k),
    clear: () => kept.clear(),
  },
});

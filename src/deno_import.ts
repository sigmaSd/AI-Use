// The sessions of the Deno version (before 0.7.0), brought in once, at this version's first launch, so that nobody
// has to connect their accounts again. That version kept them in Deno's localStorage, a SQLite file (one table,
// `data`: key, value) at <data folder>/<executable's name>/<hash>/local_storage. Only read, never changed: the old
// version still works beside this one.

import { existsSync, globSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { Saved } from "./saved.ts";
import { pickTokens, STORAGE_KEYS } from "./tokens.ts";

/** Where Deno kept its programs' data, on each system. */
function denoDataFolder(): string {
  if (process.platform === "win32") return process.env.LOCALAPPDATA ?? join(homedir(), "AppData", "Local");
  if (process.platform === "darwin") return join(homedir(), "Library", "Application Support");
  return process.env.XDG_DATA_HOME ?? join(homedir(), ".local", "share");
}

/**
 * When it was last written. SQLite first puts changes in a file beside the database (-wal), whose date is then the
 * one; an empty one says nothing, since only opening the database to read it creates it.
 */
function lastUsed(file: string): number {
  const wal = statSync(`${file}-wal`, { throwIfNoEntry: false });
  return Math.max(statSync(file).mtimeMs, wal?.size ? wal.mtimeMs : 0);
}

function readStorage(file: string): Record<string, string> {
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    const rows = db.prepare("SELECT key, value FROM data").all() as { key: unknown; value: unknown }[];
    return Object.fromEntries(rows.map(({ key, value }) => [String(key), String(value)]));
  } finally {
    db.close();
  }
}

/** Copy the newest saved sessions and zoom of the Deno version into `saved`. True when there were any. */
export function importFromDeno(saved: Saved, folder = denoDataFolder()): boolean {
  if (!existsSync(folder)) return false;
  // "aiuse" from the zip, "aiuse.so" from the .rpm
  const files = globSync(["aiuse/*/local_storage", "aiuse.so/*/local_storage"], { cwd: folder })
    .map((f) => join(folder, f))
    .sort((a, b) => lastUsed(b) - lastUsed(a));
  for (const file of files) {
    try {
      const stored = readStorage(file);
      const tokens = pickTokens(
        Object.fromEntries(Object.entries(STORAGE_KEYS).map(([field, key]) => [field, stored[key]])),
      );
      if (!Object.keys(tokens).length) continue;
      saved.keep(tokens);
      saved.setZoom(Number(stored.ui_zoom) || null);
      return true;
    } catch (e) {
      console.warn(`${file}: not imported: ${(e as Error).message}`);
    }
  }
  return false;
}

import { mkdirSync, readFileSync, utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { expect, test } from "vite-plus/test";
import { importFromDeno } from "../src/deno_import.ts";
import { Saved } from "../src/saved.ts";
import { STORAGE_KEYS } from "../src/tokens.ts";
import { scratch } from "./_env.ts";

/** A localStorage as Deno keeps it, last used `age` seconds ago. */
function denoStorage(folder: string, path: string, rows: Record<string, string>, age: number) {
  const at = join(folder, path);
  mkdirSync(at, { recursive: true });
  const file = join(at, "local_storage");
  const db = new DatabaseSync(file);
  db.exec("CREATE TABLE data (key VARCHAR UNIQUE, value VARCHAR)");
  for (const [k, v] of Object.entries(rows)) db.prepare("INSERT INTO data VALUES (?, ?)").run(k, v);
  db.close();
  const then = Date.now() / 1000 - age;
  utimesSync(file, then, then);
  return file;
}

test("Deno version: its newest sessions and zoom are brought in, and its file is left as it was", () => {
  const folder = scratch();
  denoStorage(folder, "aiuse/old", { [STORAGE_KEYS.claudeToken]: "old" }, 900);
  denoStorage(folder, "aiuse/empty", { something: "else" }, 5);
  const file = denoStorage(
    folder,
    "aiuse.so/new",
    { [STORAGE_KEYS.claudeToken]: "new", [STORAGE_KEYS.chatgptSessionToken]: "s", ui_zoom: "1.5" },
    60,
  );
  const before = readFileSync(file);
  const saved = new Saved(join(scratch(), "saved.json"));
  expect(importFromDeno(saved, folder)).toBe(true);
  expect(saved.tokens).toStrictEqual({ claudeToken: "new", chatgptSessionToken: "s" });
  expect(saved.zoom).toBe(1.5);
  expect(readFileSync(file).equals(before)).toBe(true);
});

test("Deno version: the copy used last wins, though SQLite wrote only beside its file", () => {
  const folder = scratch();
  const old = denoStorage(folder, "aiuse/x", { [STORAGE_KEYS.claudeToken]: "old" }, 60);
  const file = denoStorage(folder, "aiuse.so/x", { [STORAGE_KEYS.claudeToken]: "older" }, 900);
  // as after the app was stopped: what it changed is still in local_storage-wal
  const db = new DatabaseSync(file);
  db.exec("PRAGMA journal_mode = WAL");
  db.prepare("UPDATE data SET value = ?").run("newest");
  const then = Date.now() / 1000 - 900;
  utimesSync(file, then, then);
  writeFileSync(`${old}-wal`, ""); // left by a mere look at the old one, later than anything
  utimesSync(`${old}-wal`, Date.now() / 1000 + 60, Date.now() / 1000 + 60);
  const saved = new Saved(join(scratch(), "saved.json"));
  const found = importFromDeno(saved, folder);
  db.close();
  expect(found).toBe(true);
  expect(saved.tokens).toStrictEqual({ claudeToken: "newest" });
});

test("Deno version: nothing to bring in when it was never used", () => {
  const saved = new Saved(join(scratch(), "saved.json"));
  expect(importFromDeno(saved, join(scratch(), "missing"))).toBe(false);
  expect(importFromDeno(saved, scratch())).toBe(false);
  expect(saved.isNew).toBe(true);
});

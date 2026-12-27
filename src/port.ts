// The window's port on 127.0.0.1, kept from one launch to the next: the page's storage belongs to its origin,
// port included, so a new port each time would forget it. Chosen once from 20000–31999 (under every system's
// ephemeral range), saved in the data folder, reused while free; taken by something else, a new one.

import { readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";

const free = (port: number) =>
  new Promise<boolean>((resolve) => {
    const probe = createServer();
    probe.once("error", () => resolve(false));
    probe.listen(port, "127.0.0.1", () => probe.close(() => resolve(true)));
  });

/** The kept port, or a new free one saved in `file`. */
export async function keptPort(file: string): Promise<number> {
  const saved = Number.parseInt(readFileSyncSafe(file), 10);
  if (saved >= 20000 && saved < 32000 && (await free(saved))) return saved;
  for (;;) {
    const port = 20000 + Math.floor(Math.random() * 12000);
    if (await free(port)) {
      writeFileSync(file, `${port}\n`);
      return port;
    }
  }
}

function readFileSyncSafe(file: string): string {
  try {
    return readFileSync(file, "utf8");
  } catch {
    return ""; // first launch
  }
}

// AI Usage on Android, run by nodeapk: Node runs this file on the phone (packed by `vp pack` into
// dist/android/android.mjs), and a WebView shows the page it serves, as the computer's window does
// (shell/electron/main.ts).
//
// nodeapk's contract: listen on 127.0.0.1, print one ready line, `nodeapk: <url>`, and keep what's saved in
// NODEAPK_DATA. The key in that address lets the WebView in, and nothing else on the phone (src/guard.ts).

import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { newSecret } from "../../src/guard.ts";
import { keptPort } from "../../src/port.ts";
import { Saved } from "../../src/saved.ts";
import { serve } from "../../src/server.ts";
import { signInWith, type Shell } from "./signin.ts";

// the project's root, as on the computer: this file runs as dist/android/android.mjs
const APP_DIR = fileURLToPath(new URL("../../", import.meta.url));
const data = process.env.NODEAPK_DATA;
if (!data) {
  console.error("NODEAPK_DATA is not set: this file is started by the nodeapk shell");
  process.exit(1);
}
mkdirSync(data, { recursive: true });

const port = await keptPort(join(data, "port"));
const secret = newSecret();
const served = await serve({
  ui: join(APP_DIR, "app", "ui", "dist"),
  port,
  secret,
  saved: new Saved(join(data, "saved.json")),
  upstream: process.env.AIUSE_UPSTREAM,
  signIn: signInWith((globalThis as { nodeapk?: Shell }).nodeapk),
});
console.log(`nodeapk: ${served.origin}/?k=${secret}`);

process.on("SIGTERM", () => void served.close().then(() => process.exit(0)));

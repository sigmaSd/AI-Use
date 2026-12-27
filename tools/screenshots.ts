// Screenshots of the app for the README and the release notes: Electron offscreen (no window shown), at 2× for sharp
// text, on invented usage (tools/sample-providers.ts), never anybody's account.
//   TMPDIR=~/dev/tmp npx electron tools/screenshots.ts [out-dir]      (default docs/screenshots)
// Build first (`vp build && vp pack`): it starts the app itself, without its window, on scratch folders. Only the page
// is captured, not the window's buttons over the top bar. Edit SHOTS for the release at hand.
// No top-level await before Electron is ready: it would hang.

import { app, BrowserWindow, nativeTheme } from "electron";
import { type ChildProcess, spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { serveSample } from "./sample-providers.ts";

interface Shot {
  name: string;
  theme: "light" | "dark";
  /** With the three accounts connected (the dashboard), or none (the connect screen). */
  connected: boolean;
  width: number;
  height: number;
  /** Run in the page before the picture (open a dialog…). */
  before?: string;
}
const SHOTS: Shot[] = [
  { name: "usage-dark", theme: "dark", connected: true, width: 1200, height: 372 },
  { name: "usage-light", theme: "light", connected: true, width: 1200, height: 372 },
  { name: "connect-dark", theme: "dark", connected: false, width: 900, height: 720 },
];
const ZOOM = 2;

/** Resolves once every provider's usage is on the page, which looks for news every 5 seconds. */
const USAGE_SHOWN = `new Promise((done, fail) => {
  const since = Date.now();
  const look = setInterval(() => {
    const shown = document.getElementById("dashboard").innerText;
    if (shown.includes("%") && !shown.includes("--")) clearInterval(look), done();
    else if (Date.now() - since > 15000) clearInterval(look), fail(new Error("no usage shown"));
  }, 100);
})`;

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const out = process.argv[2] ?? join(ROOT, "docs", "screenshots");
const scratch = mkdtempSync(join(tmpdir(), "aiuse-shots-"));
app.setPath("userData", join(scratch, "camera"));
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** The app on a folder of its own, with these sessions saved: the link to its page. */
function start(
  name: string,
  tokens: object,
  upstream: string,
): Promise<{ link: string; child: ChildProcess }> {
  const data = join(scratch, name);
  mkdirSync(data);
  writeFileSync(join(data, "saved.json"), JSON.stringify({ tokens, zoom: 1 }));
  const child = spawn(process.execPath, [ROOT, "--dev", "--no-window"], {
    env: { ...process.env, AIUSE_USERDATA: data, AIUSE_UPSTREAM: upstream },
    stdio: ["ignore", "pipe", "inherit"],
  });
  return new Promise((resolve, reject) => {
    child.once("exit", (code) => reject(new Error(`the app stopped (${code})`)));
    child.stdout.on("data", (b: Buffer) => {
      const m = /AI Usage: (\S+)/.exec(b.toString());
      if (m) resolve({ link: m[1]!, child });
    });
  });
}

async function main() {
  const sample = await serveSample();
  const running: ChildProcess[] = [];
  try {
    mkdirSync(out, { recursive: true });
    const sessions = {
      claudeToken: "sample",
      chatgptSessionToken: "sample",
      opencodeToken: "sample",
      opencodeWorkspaceId: "wrk_SAMPLE",
    };
    const full = await start("connected", sessions, sample.origin);
    running.push(full.child);
    const empty = await start("empty", {}, sample.origin);
    running.push(empty.child);

    const win = new BrowserWindow({
      show: false,
      webPreferences: { offscreen: true, zoomFactor: ZOOM, sandbox: true, contextIsolation: true },
    });
    for (const shot of SHOTS) {
      win.setContentSize(shot.width * ZOOM, shot.height * ZOOM); // the constructor would clamp it to the screen's
      nativeTheme.themeSource = shot.theme; // the page's prefers-color-scheme
      await win.loadURL(shot.connected ? full.link : empty.link);
      if (shot.connected) await win.webContents.executeJavaScript(USAGE_SHOWN);
      await sleep(1000); // fonts and transitions settled
      if (shot.before) {
        await win.webContents.executeJavaScript(`${shot.before}; undefined`);
        await sleep(600);
      }
      const file = join(out, `${shot.name}.png`);
      writeFileSync(file, (await win.webContents.capturePage()).toPNG());
      console.log(file);
    }
  } finally {
    for (const child of running) {
      child.removeAllListeners("exit");
      const gone = new Promise((r) => child.once("exit", r));
      child.kill("SIGTERM");
      await gone;
    }
    sample.server.close();
    rmSync(scratch, { recursive: true, force: true });
  }
  app.quit();
}

app
  .whenReady()
  .then(main)
  .catch((e: Error) => {
    console.error(e);
    app.exit(1);
  });

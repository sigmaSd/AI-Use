// AI Usage in Electron: the main process runs the app's local server (src/server.ts), and the window shows the page
// it serves. All the Electron code is in this folder; the rest doesn't know it's there. The phone's counterpart is
// shell/android/main.ts.
//
//   --dev        print a link that opens the page in a normal browser (for testing)
//   --no-window  start without opening the window (testing; stop it with Ctrl+C)
// AIUSE_USERDATA moves everything the app keeps (tests: never the real sessions), and AIUSE_UPSTREAM, from a checkout
// only, answers in the providers' place (tools/sample-providers.ts).

import { app, type BrowserWindow, dialog, Menu, session, shell } from "electron";
import { createWriteStream, mkdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { importFromDeno } from "../../src/deno_import.ts";
import { cookieName, newSecret } from "../../src/guard.ts";
import { keptPort } from "../../src/port.ts";
import { Saved } from "../../src/saved.ts";
import { serve, type Update } from "../../src/server.ts";
import { appMenu } from "./menu.ts";
import { signIn } from "./signin.ts";
import { DOWNLOADS, installNow, watchUpdates } from "./updates.ts";
import { openWindow } from "./windows.ts";

/** The application's files: the checkout, or the package (this file is dist/app/electron.mjs in both). */
const APP_DIR = fileURLToPath(new URL("../../", import.meta.url));
const DEV = process.argv.includes("--dev");
const NO_WINDOW = process.argv.includes("--no-window");
const ICON = join(APP_DIR, "app", "icon.png");

const trial = process.env.AIUSE_USERDATA;
if (trial) app.setPath("userData", trial);
// Chromium's own log lines: only fatal ones in the package (on GNOME's Wayland it writes one every few frames)
if (app.isPackaged) app.commandLine.appendSwitch("log-level", "3");

let mainWindow: BrowserWindow | null = null;

/**
 * The main process's output, kept for when something goes wrong (userData/journal.log, restarted past 5 MB):
 * a desktop app's stderr goes nowhere anyone looks. Still printed too, from a terminal.
 */
function journal() {
  const path = join(app.getPath("userData"), "journal.log");
  let big = false;
  try {
    big = statSync(path).size > 5_000_000;
  } catch {
    /* none yet */
  }
  const out = createWriteStream(path, { flags: big ? "w" : "a" });
  out.write(`\n--- ${new Date().toISOString()} AI Usage ${app.getVersion()}\n`);
  for (const level of ["log", "warn", "error"] as const) {
    const print = console[level].bind(console);
    console[level] = (...args: unknown[]) => {
      out.write(`${args.map((a) => (a instanceof Error ? (a.stack ?? a.message) : String(a))).join(" ")}\n`);
      print(...args);
    };
  }
}

async function main() {
  const data = app.getPath("userData");
  mkdirSync(data, { recursive: true });
  journal();
  Menu.setApplicationMenu(appMenu());
  const ses = session.defaultSession;
  ses.setPermissionRequestHandler((_wc, _permission, done) => done(false)); // the page needs none
  ses.setPermissionCheckHandler(() => false);

  const saved = new Saved(join(data, "saved.json"));
  // a trial starts empty: it must not pick up the real sessions
  if (saved.isNew && !trial && importFromDeno(saved))
    console.log("sessions brought in from the Deno version");

  const port = await keptPort(join(data, "port"));
  const secret = newSecret();
  let update: Update | null = null;
  const upstream = app.isPackaged ? undefined : process.env.AIUSE_UPSTREAM;
  const served = await serve({
    ui: join(APP_DIR, "app", "ui", "dist"),
    port,
    secret,
    saved,
    upstream,
    signIn: (provider) => signIn(provider, { icon: ICON, upstream }),
    update: {
      state: () => update,
      get: () => (update?.kind === "ready" ? installNow() : void shell.openExternal(DOWNLOADS)),
    },
  });
  await ses.cookies.set({
    url: served.origin,
    name: cookieName(port),
    value: secret,
    httpOnly: true,
    sameSite: "strict",
  });

  app.on("before-quit", () => void served.close());
  for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, () => app.quit());
  const open = () => {
    mainWindow = openWindow(served.origin, ICON);
    mainWindow.on("closed", () => {
      mainWindow = null;
      app.quit();
    });
  };
  app.on("second-instance", () => {
    if (!mainWindow) return open();
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  });
  if (DEV) console.log(`AI Usage: ${served.origin}/?k=${secret}`);
  if (!NO_WINDOW) open();
  watchUpdates(
    (version) => (update = { version, kind: "ready" }),
    (version) => (update = { version, kind: "out" }),
  );
}

// one app: a second launch brings the first forward
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("window-all-closed", () => {
    if (!NO_WINDOW) app.quit();
  });
  app
    .whenReady()
    .then(main)
    .catch((e: Error) => {
      console.error(e);
      dialog.showErrorBox("AI Usage", `AI Usage couldn't start: ${e.message}`);
      app.quit();
    });
}

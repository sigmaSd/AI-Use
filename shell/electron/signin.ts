// "Sign in to …": the provider's own sign-in page in a window of the app. Once the user is in, the session cookie is
// read from that window (src/signin.ts), handed to the page as if it had been pasted, and the window closes.
//
// - The app never sees the password: it only reads the cookies of the provider's site, afterwards.
// - The sign-ins share a session of their own, in memory: nothing goes to the app's window or to disk. A provider's
//   part of it is emptied as its window closes; what's left is the account signed in with (Google, Apple), so that
//   the next provider only asks which account to use. That goes too, a while after the last window or with the app.
// - The provider's page gets no permission, no download, and no way to reach the app.
// - Once the user is in, the site is covered: its own app has no business showing here.
// - The window says which address it shows, since a password is typed there. It's a plain Electron window and says so
//   to the site: one that refuses embedded browsers (Google may), or whose check for robots doesn't pass, is left at
//   that, and the session can still be pasted.

import { BrowserWindow, nativeTheme, net, type Session, session, WebContentsView } from "electron";
import { isIn, sessionIn, SIGN_IN, workspaceOf } from "../../src/signin.ts";
import type { Provider, TokenFields } from "../../src/tokens.ts";
import { contextMenu } from "./menu.ts";
import { background, titleBar, TOPBAR_HEIGHT } from "./windows.ts";

const BAR = TOPBAR_HEIGHT + 1;
/** The cookies of one sign-in arrive one by one: look once they have settled. */
const SETTLE_MS = 400;
/** Covered this long and still no session: something is left for the user to do on the page, so show it again. */
const COVERED_MS = 10_000;
/** How long the account signed in with is remembered, for the next provider. */
const REMEMBERED_MS = 10 * 60_000;

/** The strip above the site: which address this is. The window's buttons are drawn over its end. Below it, what shows
 *  when the site is covered. */
function bar(): string {
  const { color, symbolColor } = titleBar();
  const line = nativeTheme.shouldUseDarkColors ? "#232833" : "#e3e6ec";
  const html = `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy"
content="default-src 'none'; style-src 'unsafe-inline'"><style>
html,body{margin:0;height:100%;overflow:hidden;background:${background()}}
div{box-sizing:border-box;height:${BAR}px;display:flex;align-items:center;justify-content:center;padding:0 140px;
background:${color};color:${symbolColor};border-bottom:1px solid ${line};font:13px system-ui,sans-serif;
-webkit-app-region:drag;user-select:none;white-space:nowrap}
p{color:${symbolColor};font:15px system-ui,sans-serif;text-align:center;margin-top:38vh}
b{font-weight:600;overflow:hidden;text-overflow:ellipsis}</style><div><b id="at"></b></div><p>Signed in, finishing…</p>`;
  return `data:text/html;charset=utf-8,${encodeURIComponent(html)}`;
}

const hostOf = (url: string) => URL.parse(url)?.host ?? "";

let shared: Session | null = null;
let forget: ReturnType<typeof setTimeout> | undefined;

/** The session the sign-in windows share. */
function signInSession(upstream?: string): Session {
  clearTimeout(forget);
  if (shared) return shared;
  shared = session.fromPartition("signin"); // no "persist:": in memory
  lockDown(shared);
  if (upstream) answerFrom(upstream, shared);
  return shared;
}

/** Take a provider's own site out of the shared session, and the rest later unless another sign-in starts. */
async function leave(ses: Session, site: string) {
  const { hostname } = new URL(site);
  for (const { name, domain, path } of await ses.cookies.get({ domain: hostname }))
    await ses.cookies.remove(`https://${(domain ?? hostname).replace(/^\./, "")}${path ?? "/"}`, name);
  await ses.clearStorageData({
    origin: site,
    storages: ["localstorage", "indexdb", "serviceworkers", "cachestorage", "filesystem"],
  });
  if (open.size) return;
  clearTimeout(forget);
  forget = setTimeout(() => {
    ses.clearStorageData().catch((e: Error) => console.warn(`sign-ins not emptied: ${e.message}`));
  }, REMEMBERED_MS);
}

function lockDown(ses: Session) {
  ses.setPermissionRequestHandler((_wc, _permission, done) => done(false));
  ses.setPermissionCheckHandler(() => false);
  ses.on("will-download", (e) => e.preventDefault());
}

/** Sample data only: tools/sample-providers.ts answers for every site, as it does in src/remote.ts. */
function answerFrom(upstream: string, ses: Session) {
  ses.protocol.handle("https", (req) => {
    const { host, pathname, search } = new URL(req.url);
    return net.fetch(`${upstream}/${host}${pathname}${search}`);
  });
}

const open = new Map<Provider, { win: BrowserWindow; done: Promise<TokenFields | null> }>();

/** The session once the user has signed in, or null when they closed the window first. */
export function signIn(
  provider: Provider,
  { icon, upstream }: { icon: string; upstream?: string | undefined },
): Promise<TokenFields | null> {
  const already = open.get(provider);
  if (already) {
    already.win.focus();
    return already.done;
  }
  const { name, site, start } = SIGN_IN[provider];
  const ses = signInSession(upstream);

  const webPreferences = { session: ses, sandbox: true, contextIsolation: true, nodeIntegration: false };
  const win = new BrowserWindow({
    width: 560,
    height: 760,
    minWidth: 380,
    minHeight: 420,
    title: `Sign in to ${name}`,
    icon,
    backgroundColor: background(),
    autoHideMenuBar: true,
    titleBarStyle: "hidden",
    titleBarOverlay: process.platform === "darwin" ? { height: TOPBAR_HEIGHT } : titleBar(),
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false },
  });
  const view = new WebContentsView({ webPreferences });
  view.setBackgroundColor("#ffffff"); // what a site that sets none expects
  win.contentView.addChildView(view);
  const fit = () => {
    const { width, height } = win.getContentBounds();
    view.setBounds({ x: 0, y: BAR, width, height: Math.max(0, height - BAR) });
  };
  fit();
  win.on("resize", fit);

  const wc = view.webContents;
  const barReady = win.loadURL(bar());
  const say = (text: string) =>
    void barReady
      .then(() => win.webContents.executeJavaScript(`at.textContent=${JSON.stringify(text)};0`))
      .catch(() => {
        /* closed meanwhile */
      });
  say(hostOf(start));

  let workspace: string | null = null;
  const popups = new Set<BrowserWindow>();
  const done = new Promise<TokenFields | null>((resolve) => {
    let result: TokenFields | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let covered: ReturnType<typeof setTimeout> | undefined;
    const cover = async () => {
      const cookies = await ses.cookies.get({ url: site });
      if (covered || win.isDestroyed() || wc.isDestroyed() || !isIn(provider, cookies, wc.getURL())) return;
      view.setVisible(false);
      covered = setTimeout(() => {
        console.warn(`sign-in ${provider}: signed in, but the session isn't complete`);
        if (!win.isDestroyed()) view.setVisible(true);
      }, COVERED_MS);
    };
    const look = () => {
      void cover();
      clearTimeout(timer);
      timer = setTimeout(async () => {
        const found = sessionIn(provider, await ses.cookies.get({ url: site }), workspace);
        if (!found || result || win.isDestroyed()) return;
        result = found;
        win.close();
      }, SETTLE_MS);
    };
    ses.cookies.on("changed", look);
    const moved = (url: string) => {
      say(hostOf(url));
      workspace = workspaceOf(url) ?? workspace;
      look();
    };
    wc.on("did-navigate", (_e, url, status) => {
      // the site and its answer only: a sign-in's addresses carry secrets
      console.log(`sign-in ${provider}: ${hostOf(url)} ${status}`);
      moved(url);
    });
    wc.on("did-navigate-in-page", (_e, url, isMainFrame) => isMainFrame && moved(url));
    wc.on("did-fail-load", (_e, code, why, url, isMainFrame) => {
      if (!isMainFrame || code === -3) return; // -3: replaced by another page
      console.warn(`sign-in ${provider}: ${hostOf(url)} ${why}`);
      say(`${hostOf(url)} can't be reached`);
    });
    // a page that asks before leaving must not keep the window open
    wc.on("will-prevent-unload", (e) => e.preventDefault());
    win.once("closed", () => {
      clearTimeout(timer);
      clearTimeout(covered);
      ses.cookies.removeListener("changed", look);
      open.delete(provider);
      for (const popup of popups) if (!popup.isDestroyed()) popup.destroy();
      if (!wc.isDestroyed()) wc.close(); // a view isn't closed with its window
      console.log(`sign-in ${provider}: ${result ? "session taken" : "closed before the end"}`);
      leave(ses, site)
        .catch((e: Error) => console.warn(`sign-in ${provider}: not emptied: ${e.message}`))
        .finally(() => resolve(result));
    });
  });

  const guard = (contents: Electron.WebContents, owner: BrowserWindow) => {
    contents.on("will-navigate", (e, url) => {
      if (!url.startsWith("https://")) e.preventDefault();
    });
    contents.on("context-menu", (_e, params) => contextMenu(contents, params)?.popup({ window: owner }));
    // "Continue with …" may open a window of its own: in the same session, titled with its address
    contents.setWindowOpenHandler(({ url }) =>
      url.startsWith("https://") || url === "about:blank"
        ? {
            action: "allow",
            overrideBrowserWindowOptions: {
              parent: win,
              icon,
              width: 520,
              height: 680,
              autoHideMenuBar: true,
              webPreferences,
            },
          }
        : { action: "deny" },
    );
    contents.on("did-create-window", (popup) => {
      popups.add(popup);
      popup.once("closed", () => popups.delete(popup));
      popup.on("page-title-updated", (e) => e.preventDefault());
      popup.webContents.on("did-navigate", (_e, url, status) => {
        console.log(`sign-in ${provider}: ${hostOf(url)} ${status} (popup)`);
        popup.setTitle(hostOf(url));
      });
      guard(popup.webContents, popup);
    });
  };
  guard(wc, win);

  open.set(provider, { win, done });
  void wc.loadURL(start).catch(() => {
    /* said by did-fail-load */
  });
  return done;
}

// Make "AI Usage" in the desktop menu run this checkout (`vp run install-dev`), for working on it: every launch
// rebuilds the window and the Electron entry (well under a second) and starts Electron on the source, so what
// opens is always the code as it is now. A build that fails keeps the last one.
//   ~/.local/bin/aiuse                         the launcher (a shell script)
//   ~/.local/share/applications/io.github.sigmasd.aiuse.desktop  the menu entry, pointing at it
// `vp run install-app` puts the AppImage in its place.

import { spawn } from "node:child_process";
import { chmod, copyFile, mkdir, rm, stat, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const home = process.env.HOME!;
const root = fileURLToPath(new URL("..", import.meta.url)).replace(/\/$/, "");
const bin = `${home}/.local/bin/aiuse`;
const desktop = `${home}/.local/share/applications/io.github.sigmasd.aiuse.desktop`;
const iconDir = `${home}/.local/share/icons/hicolor/scalable/apps`;

await mkdir(`${home}/.local/bin`, { recursive: true });
await rm(bin).catch(() => {}); // the AppImage's symlink
await writeFile(
  bin,
  `#!/bin/sh
# AI Usage from the checkout at ${root} (written by its tools/install-dev.ts;
# \`vp run install-app\` there puts the AppImage back)
cd "${root}" || exit 1
log="\${XDG_STATE_HOME:-$HOME/.local/state}/aiuse-dev-build.log"
mkdir -p "$(dirname "$log")"
# the page and the Electron entry as the source is now; on failure the last build stays (see the log)
{ node_modules/.bin/vp build && node_modules/.bin/vp pack; } > "$log" 2>&1
exec node_modules/.bin/electron . "$@"
`,
);
await chmod(bin, 0o755);

await mkdir(iconDir, { recursive: true });
await copyFile(`${root}/app/icon.svg`, `${iconDir}/io.github.sigmasd.aiuse.svg`);
// an existing icon cache hides an icon added after it was made (the menu then shows none): refresh it, but
// only one that exists, since creating one could hide icons other apps install later
const hicolor = `${home}/.local/share/icons/hicolor`;
if (
  await stat(`${hicolor}/icon-theme.cache`).then(
    () => true,
    () => false,
  )
)
  await new Promise<void>((resolve) => {
    const child = spawn("gtk-update-icon-cache", ["-f", "-t", hicolor], { stdio: "ignore" });
    child.on("error", () => resolve());
    child.on("close", () => resolve());
  });
await mkdir(`${home}/.local/share/applications`, { recursive: true });
await writeFile(
  desktop,
  `[Desktop Entry]
Type=Application
Name=AI Usage
Comment=Claude, ChatGPT and OpenCode Go usage in one window
Exec=${bin} %U
Icon=io.github.sigmasd.aiuse
Terminal=false
StartupWMClass=io.github.sigmasd.aiuse
Categories=Utility;
`,
);
console.log(`AI Usage in the menu now runs ${root}:\n  ${bin}\n  ${desktop}`);

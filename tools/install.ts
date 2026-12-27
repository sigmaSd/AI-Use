// Installs the built app for the current user, on Linux (`vp run install-app` builds the AppImage, then runs
// this):
//   ~/.local/share/aiuse/app/AI-Usage.AppImage    the app
//   ~/.local/bin/aiuse                            symlink to it
//   ~/.local/share/applications/io.github.sigmasd.aiuse.desktop     the menu entry (its window belongs to it)
//   ~/.local/share/icons/hicolor/scalable/apps/io.github.sigmasd.aiuse.svg
// The saved sessions (~/.config/AI Usage/) are not touched.

import { spawn } from "node:child_process";
import { chmod, copyFile, mkdir, readdir, rm, stat, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

/** Does this program run? (false when it is missing) */
const works = (cmd: string, args: string[]) =>
  new Promise<boolean>((resolve) => {
    const child = spawn(cmd, args, { stdio: "ignore" });
    child.on("error", () => resolve(false));
    child.on("close", (code) => resolve(code === 0));
  });

const home = process.env.HOME!;
const packages = fileURLToPath(new URL("../dist/packages/", import.meta.url));
const dest = `${process.env.XDG_DATA_HOME ?? `${home}/.local/share`}/aiuse/app`;
const appImage = `${dest}/AI-Usage.AppImage`;
const bin = `${home}/.local/bin/aiuse`;
const desktop = `${home}/.local/share/applications/io.github.sigmasd.aiuse.desktop`;
const iconDir = `${home}/.local/share/icons/hicolor/scalable/apps`;

const built = (await readdir(packages).catch(() => []))
  .filter((f) => /^AI-Usage-.+\.AppImage$/.test(f))
  .sort();
if (!built.length) {
  console.error("No AppImage in dist/packages: run `vp run install-app`, which builds it first.");
  process.exit(1);
}
const source = join(packages, built.at(-1)!);

await rm(dest, { recursive: true }).catch(() => {}); // the previous build
await mkdir(dest, { recursive: true });
await copyFile(source, appImage);
await chmod(appImage, 0o755);

await mkdir(`${home}/.local/bin`, { recursive: true });
await rm(bin).catch(() => {});
await symlink(appImage, bin);

await mkdir(iconDir, { recursive: true });
await copyFile(
  fileURLToPath(new URL("../app/icon.svg", import.meta.url)),
  `${iconDir}/io.github.sigmasd.aiuse.svg`,
);
// only refresh an existing cache: creating one could hide icons other apps install later
const hicolor = `${home}/.local/share/icons/hicolor`;
if (
  await stat(`${hicolor}/icon-theme.cache`).then(
    () => true,
    () => false,
  )
) {
  await works("gtk-update-icon-cache", ["-f", "-t", hicolor]);
}

await mkdir(`${home}/.local/share/applications`, { recursive: true });
await writeFile(
  desktop,
  `[Desktop Entry]
Type=Application
Name=AI Usage
Comment=Claude, ChatGPT and OpenCode Go usage in one window
Exec=${appImage} %U
Icon=io.github.sigmasd.aiuse
Terminal=false
StartupWMClass=io.github.sigmasd.aiuse
Categories=Utility;
`,
);
console.log(
  `Installed (${built.at(-1)}):\n  ${appImage}\n  ${bin}\n  ${desktop}\n  ${iconDir}/io.github.sigmasd.aiuse.svg`,
);
// the AppImage mounts itself with FUSE (its runtime has libfuse 3 inside, but needs the system's fusermount3)
if (!(await works("fusermount3", ["-V"])))
  console.warn(
    "The app will not open yet: the AppImage needs fusermount3, missing here.\n  sudo dnf install fuse3",
  );

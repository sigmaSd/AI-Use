// The whole toolchain, through Vite+ (`vp`):
//   vp build   the page (app/ui/index.html and its script) → app/ui/dist/
//   vp pack    what runs on Node, each one file with its dependencies in: Electron's main process →
//              dist/app/electron.mjs, and the Android app's entry (nodeapk) → dist/android/android.mjs
//   vp check   format (Oxfmt), lint (Oxlint) and type-check (TypeScript 7), at commit (.vite-hooks/pre-commit)
//   vp lint    lint and type-check, no formatting: while editing
//   vp test    the tests (Vitest), tests/*.test.ts
//   vp run dev the app from this checkout (builds, then starts Electron)

import { fileURLToPath } from "node:url";
import { defineConfig } from "vite-plus";
import type { UserConfig as PackUserConfig } from "vite-plus/pack";
import pkg from "./package.json" with { type: "json" };

const ui = fileURLToPath(new URL("./app/ui/", import.meta.url));

/** How the Node entry points are packed: dependencies bundled in, so no package ships node_modules. */
const packed: PackUserConfig = {
  format: "esm",
  platform: "node",
  target: "node24",
  clean: true,
  dts: false,
  deps: { alwaysBundle: [/.*/], neverBundle: ["electron"], onlyBundle: false },
};

export default defineConfig({
  root: ui,
  base: "/",
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  build: {
    outDir: "dist",
    emptyOutDir: true,
    target: "chrome120", // Electron's Chromium is newer; a phone's WebView may lag behind it
  },

  fmt: {
    printWidth: 110,
    ignorePatterns: ["app/ui/dist/**", "dist/**", "scripts/**", "flatpak/**", "pnpm-lock.yaml", "*.md"],
  },
  lint: {
    // scripts/: left by the Deno version
    ignorePatterns: ["app/ui/dist/**", "dist/**", "scripts/**"],
    options: { typeAware: true, typeCheck: true },
    rules: {
      // deliberate here: the page starts work it doesn't wait for (each catches and shows its own errors)
      "typescript/no-floating-promises": "off",
      // deliberate here: untyped input (JSON) is cleaned with String(x ?? "")
      "typescript/no-base-to-string": "off",
      "typescript/restrict-template-expressions": "off",
    },
    overrides: [{ files: ["tests/**"], rules: { "typescript/require-array-sort-compare": "off" } }],
  },
  // formatted, linted and type-checked when committed (.vite-hooks/pre-commit), not while editing
  staged: { "*": "vp check --fix" },
  test: {
    root: fileURLToPath(new URL(".", import.meta.url)),
    include: ["tests/*.test.ts"],
  },
  pack: [
    { ...packed, entry: { electron: "shell/electron/main.ts" }, outDir: "dist/app" },
    { ...packed, entry: { android: "shell/android/main.ts" }, outDir: "dist/android" },
  ],
});

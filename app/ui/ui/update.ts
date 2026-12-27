// A new version (shell/electron/updates.ts), offered in a line under the top bar: restart into it when it's already
// downloaded, or open its download page when the system's package manager has to install it.

import type { Update } from "../../../src/server.ts";

const EVERY_MS = 60_000;

export function watchUpdate(): void {
  const bar = document.getElementById("update")!;
  const text = document.getElementById("update-text")!;
  const get = document.getElementById("update-get") as HTMLButtonElement;
  get.addEventListener("click", () => {
    fetch("/api/update", { method: "POST" }).catch((e) => console.warn("[aiuse] update:", e));
  });
  const look = async () => {
    const res = await fetch("/api/update").catch(() => null);
    if (!res?.ok) return;
    const { update } = (await res.json()) as { update: Update | null };
    bar.hidden = !update;
    if (!update) return;
    text.textContent = `AI Usage ${update.version} is ${update.kind}`;
    get.textContent = update.kind === "ready" ? "Restart to update" : "Download";
  };
  void look();
  setInterval(look, EVERY_MS);
}

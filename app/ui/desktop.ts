// The window is an app, not a web page: no browser context menu (Reload, Inspect…) outside text fields, where
// right-click keeps copy and paste (shell/electron/menu.ts), and a file dropped on it never replaces the page.
// On the phone, no long-press menu either.

document.addEventListener("contextmenu", (e) => {
  const target = e.target as Element;
  if (!target.closest?.("input, textarea, [contenteditable]") && !window.getSelection()?.toString())
    e.preventDefault();
});
document.addEventListener("dragover", (e) => e.preventDefault());
document.addEventListener("drop", (e) => e.preventDefault());

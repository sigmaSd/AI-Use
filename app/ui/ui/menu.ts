// The top bar's "manage" menu, a <details>: the browser only closes one when its own title is clicked. A menu closes
// once something in it is chosen, on a click anywhere else, and on Escape. The zoom buttons keep it open: they are
// pressed several times in a row.

export function initMenu(menu: HTMLDetailsElement): void {
  document.addEventListener("click", (e) => {
    const target = e.target as Element;
    if (!menu.contains(target) || target.closest(".reset-link")) menu.open = false;
  });
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || !menu.open) return;
    menu.open = false;
    menu.querySelector("summary")?.focus();
  });
}

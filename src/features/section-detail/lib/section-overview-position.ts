function scrollPane(overview: HTMLDetailsElement) {
  for (const selector of [
    "[data-detail-scroll-container]",
    "[data-shell-scroll-container]",
  ]) {
    const pane = overview.closest<HTMLElement>(selector);
    if (pane && getComputedStyle(pane).overflowY === "auto") return pane;
  }
  return null;
}

// Measure just before the update. A reader who scrolled past the facts
// while waiting for personal data should not be pulled back to them.
export function rememberOverviewPosition(overview: HTMLDetailsElement) {
  if (!overview.open) return;
  const pane = scrollPane(overview);
  if (!pane) return;
  const viewport = pane.getBoundingClientRect();
  const before = overview.getBoundingClientRect();
  if (before.bottom <= viewport.top || before.top >= viewport.bottom) return;

  return (current: HTMLDetailsElement) => {
    if (!current.isConnected || !current.open) return;
    // The desktop pane belongs to the keyed controller and may be new.
    const active = scrollPane(current);
    if (active)
      active.scrollTop += current.getBoundingClientRect().top - before.top;
  };
}

function scrollPane(info: HTMLElement) {
  for (const selector of [
    "[data-detail-scroll-container]",
    "[data-shell-scroll-container]",
  ]) {
    const pane = info.closest<HTMLElement>(selector);
    if (pane && getComputedStyle(pane).overflowY === "auto") return pane;
  }
  return null;
}

// Measure just before the update. A reader who scrolled past the facts
// while waiting for personal data should not be pulled back to them.
export function rememberSectionDetails(info: HTMLElement) {
  const open = [
    ...info.querySelectorAll<HTMLDetailsElement>("details[id][open]"),
  ];
  if (!open.length) return;
  const viewport = scrollPane(info)?.getBoundingClientRect();
  const visible = open.find((detail) => {
    const rect = detail.getBoundingClientRect();
    return viewport && rect.bottom > viewport.top && rect.top < viewport.bottom;
  });
  const top = visible?.getBoundingClientRect().top;
  const focused = document.activeElement;

  return (current: HTMLElement) => {
    if (!current.isConnected) return;
    for (const previous of open) {
      const detail = current.querySelector<HTMLDetailsElement>(
        `#${previous.id}`,
      );
      if (!detail) continue;
      if (current !== info) detail.open = true;
      if (
        previous.contains(focused) &&
        document.activeElement === document.body
      ) {
        const link =
          focused instanceof HTMLAnchorElement
            ? [...detail.querySelectorAll("a")].find(
                (a) => a.href === focused.href,
              )
            : null;
        (link ?? detail.querySelector("summary"))?.focus({
          preventScroll: true,
        });
      }
    }
    if (visible && top !== undefined) {
      const detail = current.querySelector<HTMLDetailsElement>(
        `#${visible.id}`,
      );
      const pane = scrollPane(current);
      if (pane && detail?.open)
        pane.scrollTop += detail.getBoundingClientRect().top - top;
    }
  };
}

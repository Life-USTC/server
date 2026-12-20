/** Scroll the active link within its own navigation, without moving the page. */
export function revealNavigationLink(link: HTMLAnchorElement) {
  const strip = link.parentElement;
  if (!strip) return;
  const observer = new ResizeObserver(() => {
    if (!strip.clientWidth || strip.scrollWidth <= strip.clientWidth) return;
    if (
      strip.contains(document.activeElement) &&
      document.activeElement !== link
    )
      return;
    const viewport = strip.getBoundingClientRect();
    const item = link.getBoundingClientRect();
    if (item.left < viewport.left || item.right > viewport.right) {
      strip.scrollLeft +=
        item.left -
        viewport.left -
        Math.max(0, (strip.clientWidth - item.width) / 2);
    }
  });
  observer.observe(strip);
  observer.observe(link);
  return () => observer.disconnect();
}

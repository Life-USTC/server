// CSS Grid provides the single-column and pre-hydration layouts. In two columns,
// keep the DOM in reading order and position each card below the shorter column.
export function homeMasonry(board: HTMLElement, _tiles: unknown) {
  let frame = 0;
  function layout() {
    const styles = getComputedStyle(board);
    const cards = Array.from(board.children) as HTMLElement[];
    for (const card of cards) observer.observe(card);
    if (styles.getPropertyValue("--home-columns").trim() !== "2") {
      board.style.height = "";
      for (const card of cards) {
        card.style.gridRow = "";
        card.style.removeProperty("--home-column");
        card.style.translate = "";
      }
      return;
    }
    const gap = Number.parseFloat(styles.rowGap);
    const bottoms = [0, 0];
    // CSS assigns widths before this read. Measure all six cards together so
    // changing one column never forces a layout to measure the next card.
    const heights = cards.map((card) => card.getBoundingClientRect().height);
    for (const [index, card] of cards.entries()) {
      const full = card.dataset.full === "true";
      const column = bottoms[0] <= bottoms[1] ? 0 : 1;
      const top = full ? Math.max(...bottoms) : bottoms[column];
      card.style.gridRow = "1";
      card.style.setProperty("--home-column", String(column + 1));
      card.style.translate = `0 ${top}px`;
      const bottom = top + heights[index] + gap;
      if (full) bottoms.fill(bottom);
      else bottoms[column] = bottom;
    }
    board.style.height = `${Math.max(...bottoms) - gap}px`;
  }
  function schedule() {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(layout);
  }
  const observer = new ResizeObserver(schedule);
  observer.observe(board);
  schedule();
  return {
    update: schedule,
    destroy() {
      observer.disconnect();
      cancelAnimationFrame(frame);
    },
  };
}

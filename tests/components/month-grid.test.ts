import { expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import MonthGrid, {
  type MonthDay,
} from "#lib/components/calendar/MonthGrid.svelte";

const days: MonthDay[] = Array.from({ length: 31 }, (_, i) => ({
  key: `2026-03-${String(i + 1).padStart(2, "0")}`,
  label: `March ${i + 1}`,
  isToday: i === 5,
  events:
    i === 5
      ? [
          {
            title: "A long event title that must stay within the day cell",
            color: "#396cb4",
          },
          { title: "Another event", color: "#25805e" },
          { title: "Third event", color: "#7953a7" },
        ]
      : [],
}));
const weekdays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

it.each([390, 1440])(
  "keeps dates usable at %ipx and forwards selection",
  async (width) => {
    await page.viewport(width, 900);
    const onselect = vi.fn();
    await render(MonthGrid, {
      days,
      weekdays,
      selected: "2026-03-06",
      onselect,
    });
    const selected = page.getByRole("button", { name: "March 6", exact: true });
    await expect.element(selected).toHaveAttribute("aria-pressed", "true");
    expect(
      selected.element().getBoundingClientRect().height,
    ).toBeGreaterThanOrEqual(44);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
    await page.getByRole("button", { name: "March 7", exact: true }).click();
    expect(onselect).toHaveBeenCalledWith("2026-03-07");
  },
);

it("identifies the selected linked date independently of today", async () => {
  await render(MonthGrid, {
    days,
    weekdays,
    selected: "2026-03-07",
    hrefFor: (day) => `?date=${day}`,
  });
  const selected = page.getByRole("link", { name: "March 7", exact: true });
  await expect.element(selected).toHaveAttribute("aria-current", "date");
  await expect.element(selected).toHaveAttribute("href", "?date=2026-03-07");
  await expect
    .element(page.getByRole("link", { name: "March 6", exact: true }))
    .not.toHaveAttribute("aria-current");
});

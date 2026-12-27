import {
  calendarGrid,
  shiftCalendarDay,
  shiftCalendarMonth,
} from "./calendarGrid";
import { $ } from "./dom";
import { projectDate } from "./places";

type MenuOptions = {
  st: { date: string; time: string };
  signal: AbortSignal;
  applyTime: (date: string, time: string) => void;
  pickDayWithKeyboard: (date: string) => void;
};

const dayOffset: Partial<Record<string, number>> = {
  ArrowUp: -7,
  ArrowDown: 7,
  ArrowRight: 1,
  ArrowLeft: -1,
};

const isOpen = (menu: HTMLElement) => menu.matches(":popover-open");

function positionMenu(menu: HTMLElement, button: HTMLElement) {
  const bounds = button.getBoundingClientRect();
  const top = `${Math.round(bounds.bottom + 7)}px`;
  menu.style.top = top;
  menu.style.setProperty("--picker-top", top);
  menu.style.right = `${Math.max(
    8,
    Math.min(innerWidth - menu.offsetWidth - 8, innerWidth - bounds.right),
  )}px`;
}

export function createMapMenus({
  st,
  signal,
  applyTime,
  pickDayWithKeyboard,
}: MenuOptions) {
  const chooser = $("#map-menu");
  const layerTool = $("#layer-tool");
  const dock = $(".panel-top");
  const picker = $("#map-calendar");
  const filterMenu = $("#filter-menu");
  const filterButton = $("#place-filter");
  let month = st.date.slice(0, 7);
  let anchor: HTMLElement | undefined;
  const { paintMonth } = calendarGrid({ st, picker });

  filterButton.addEventListener(
    "click",
    () => {
      const bounds = dock.getBoundingClientRect();
      filterMenu.style.top = `${bounds.bottom + 7}px`;
      filterMenu.style.left = `${bounds.left}px`;
    },
    { signal },
  );
  document.addEventListener(
    "pointerdown",
    (event) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      const outside = (menu: HTMLElement, button?: HTMLElement) =>
        isOpen(menu) && !menu.contains(target) && !button?.contains(target);
      if (outside(picker, anchor)) picker.hidePopover();
      if (outside(chooser, layerTool)) chooser.hidePopover();
    },
    { signal, capture: true },
  );
  window.addEventListener(
    "resize",
    () => {
      if (anchor && isOpen(picker)) positionMenu(picker, anchor);
      if (isOpen(chooser)) positionMenu(chooser, layerTool);
    },
    { signal },
  );
  chooser.addEventListener(
    "toggle",
    () => layerTool.setAttribute("aria-expanded", String(isOpen(chooser))),
    { signal },
  );
  picker.addEventListener(
    "toggle",
    () => anchor?.setAttribute("aria-expanded", String(isOpen(picker))),
    { signal },
  );
  picker.addEventListener(
    "keydown",
    (event) => {
      const offset = dayOffset[event.key];
      const target = event.target;
      if (
        !offset ||
        !(target instanceof HTMLElement) ||
        !target.matches(".cell") ||
        !target.dataset.v
      )
        return;
      event.preventDefault();
      pickDayWithKeyboard(shiftCalendarDay(target.dataset.v, offset));
    },
    { signal },
  );

  function focusCurrentDay() {
    picker
      .querySelector<HTMLElement>(".cell[aria-pressed=true]")
      ?.focus({ preventScroll: true });
  }

  function handleAction(action: string, value: string, trigger?: HTMLElement) {
    switch (action) {
      case "choose-map":
        if (isOpen(chooser)) chooser.hidePopover();
        else {
          picker.hidePopover();
          chooser.showPopover();
          positionMenu(chooser, trigger ?? layerTool);
        }
        return true;
      case "time":
        if (isOpen(picker)) picker.hidePopover();
        else if (trigger) {
          chooser.hidePopover();
          anchor = trigger;
          month = st.date.slice(0, 7);
          paintMonth(month);
          picker.showPopover();
          positionMenu(picker, anchor);
          anchor.setAttribute("aria-expanded", "true");
          focusCurrentDay();
        }
        return true;
      case "month": {
        const shift = Number(value);
        if (shift !== -1 && shift !== 1) return true;
        month = shiftCalendarMonth(month, shift);
        paintMonth(month);
        picker
          .querySelector<HTMLElement>(`[data-do="month"][data-v="${shift}"]`)
          ?.focus({ preventScroll: true });
        return true;
      }
      case "pick-day":
        applyTime(value, st.time);
        month = st.date.slice(0, 7);
        paintMonth(month);
        focusCurrentDay();
        return true;
      case "pick-hour":
        picker.hidePopover();
        applyTime(st.date, value);
        return true;
      case "now":
        picker.hidePopover();
        applyTime(...projectDate(new Date()));
        return true;
      default:
        return false;
    }
  }

  function handleEscape(event: KeyboardEvent) {
    // Let the browser close the native filter popover without clearing the map selection.
    if (isOpen(filterMenu)) return true;
    if (isOpen(chooser)) {
      event.preventDefault();
      chooser.hidePopover();
      layerTool.focus();
      return true;
    }
    if (isOpen(picker)) {
      event.preventDefault();
      picker.hidePopover();
      anchor?.focus();
      return true;
    }
    return false;
  }

  return { handleAction, handleEscape, chooser, filterMenu };
}

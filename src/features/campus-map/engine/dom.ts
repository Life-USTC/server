// These nodes belong to the mounted map page or are created before it binds
// its controls. Generated selectors outside this list must handle absence.
const mountedSelectors = {
  "#atlas": "div",
  "#aed-tool": "button",
  "#campus-labels": "div",
  "#campuses": "nav",
  "#clear": "button",
  "#content": "div",
  "#filter-menu": "div",
  "#fold-panel": "button",
  "#handle": "button",
  "#labels": "div",
  "#layer-tool": "button",
  "#legendbox": "div",
  "#map-menu": "div",
  "#mapview": "div",
  "#modal": "dialog",
  "#modal-inner": "div",
  "#navtools": "div",
  "#overview-tool": "button",
  "#panel": "aside",
  "#paper": "canvas",
  "#place-filter": "button",
  "#rail-picker": "nav",
  "#ranges": "nav",
  "#ride-layer": "div",
  "#scale": "span",
  "#scene": "canvas",
  "#search": "input",
  "#shell": "div",
  "#slash": "kbd",
  "#streettrace path": "path",
  "#surround": "canvas",
  "#tabs": "nav",
  "#map-calendar": "div",
  "#venue-pin": "aside",
  "#venue-search": "button",
  "#when": "button",
  ".panel-top": "div",
} as const;

type MountedSelector = keyof typeof mountedSelectors;
type ElementByTag<Tag> = Tag extends keyof HTMLElementTagNameMap
  ? HTMLElementTagNameMap[Tag]
  : Tag extends keyof SVGElementTagNameMap
    ? SVGElementTagNameMap[Tag]
    : never;

export function $<Selector extends MountedSelector>(
  selector: Selector,
): ElementByTag<(typeof mountedSelectors)[Selector]>;
export function $<E extends Element = HTMLElement>(
  selector: string,
): E | null | undefined;
export function $(selector: string): Element | null | undefined {
  const atlas = document.getElementById("atlas");
  const node = selector === "#atlas" ? atlas : atlas?.querySelector(selector);
  if (!node && Object.hasOwn(mountedSelectors, selector))
    throw new Error("Missing campus map element: " + selector);
  return node;
}

export function requiredElement<E extends Element = HTMLElement>(
  selector: string,
) {
  const node = $<E>(selector);
  if (!node) throw new Error("Missing campus map element: " + selector);
  return node;
}

export function $$<Tag extends keyof HTMLElementTagNameMap>(
  selector: Tag,
): HTMLElementTagNameMap[Tag][];
export function $$<E extends Element = HTMLElement>(selector: string): E[];
export function $$(selector: string): Element[] {
  return Array.from($("#atlas").querySelectorAll(selector));
}

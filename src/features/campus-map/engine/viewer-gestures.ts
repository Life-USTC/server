import type { Camera, Point } from "@life-ustc/campus-map";
import type { Viewer } from "./map";
import { pointerPosition } from "./viewer-geometry";

type MarkerElement = HTMLElement | SVGElement;

export interface PointerContact {
  marker: MarkerElement | null;
  x: number;
  y: number;
  sx: number;
  sy: number;
  drag: boolean;
  noclick: boolean;
}

interface Pinch {
  camera: Camera;
  x: number;
  y: number;
  span: number;
}

const KEYBOARD_PAN: Record<string, Point | undefined> = {
  ArrowUp: [0, 43],
  ArrowDown: [0, -43],
  ArrowLeft: [43, 0],
  ArrowRight: [-43, 0],
};

export function bindMapGestures(view: Viewer, signal: AbortSignal) {
  let gestureRect: DOMRect | undefined;
  let pinch: Pinch | undefined;
  const el = view.frame,
    markers =
      "#labels button,#campus-labels button,#ride-layer button,.room-shape",
    m = view.inputs;
  let frameRect = el.getBoundingClientRect();
  const refreshRect = () => {
    frameRect = el.getBoundingClientRect();
    if (!m.size) gestureRect = undefined;
  };
  const rectObserver = new ResizeObserver(refreshRect);
  rectObserver.observe(el);
  signal.addEventListener("abort", () => rectObserver.disconnect(), {
    once: true,
  });
  window.addEventListener("scroll", refreshRect, {
    capture: true,
    passive: true,
    signal,
  });
  const move = (e: PointerEvent) => {
    const item = m.get(e.pointerId);
    if (!item || !gestureRect) return;
    const [x, y] = pointerPosition(e, gestureRect);
    if (x === item.x && y === item.y) return;
    if (pinch) {
      const [a, b] = m.values();
      const other = a === item ? b : a;
      if (!other) return;
      const { span, camera, x: ox, y: oy } = pinch;
      const distance = Math.hypot(x - other.x, y - other.y);
      const dx = (x + other.x) / 2 - ox,
        dy = (y + other.y) / 2 - oy;
      if (span > 1 && distance > 1) {
        view.userMoved = true;
        view.dragging = true;
        view.moveTo(
          view.anchored(camera, distance / span, ox, oy, dx, dy),
          false,
        );
      }
    } else if (item.drag || Math.hypot(x - item.sx, y - item.sy) > 4) {
      view.dragging = true;
      view.pan(
        x - (item.drag ? item.x : item.sx),
        y - (item.drag ? item.y : item.sy),
      );
      item.drag = true;
    }
    item.x = x;
    item.y = y;
  };
  const done = (e: PointerEvent) => {
    const was = m.get(e.pointerId);
    if (!was) return;
    if (e.type === "pointerup") move(e);
    m.delete(e.pointerId);
    if (!m.size && view.dragging) {
      view.dragging = false;
      view.request();
    }
    el.classList.toggle("moving", m.size > 0);
    if (pinch) {
      pinch = undefined;
      // Continue panning from the remaining finger without another dead zone.
      for (const item of m.values()) item.drag = true;
    }
    if (
      e.type !== "pointerup" ||
      was.drag ||
      was.noclick ||
      e.button !== 0 ||
      m.size
    )
      return;
    if (was.marker) {
      const { do: action, v } = was.marker.dataset;
      const target = was.marker.isConnected
        ? was.marker
        : [...el.querySelectorAll<MarkerElement>(markers)].find(
            (node) => node.dataset.do === action && node.dataset.v === v,
          );
      if (
        target &&
        !(target instanceof HTMLElement && target.hidden) &&
        target.getClientRects().length
      )
        target.dispatchEvent(
          new MouseEvent("click", { bubbles: true, cancelable: true }),
        );
      return;
    }
    // A tap can arrive before the last gesture's settled frame and GPU pick camera.
    if (view.raf) {
      cancelAnimationFrame(view.raf);
      view.raf = 0;
      view.draw();
    }
    const { site, pixels } = view.campusAt(was.x, was.y, view.visible);
    const overview =
      site &&
      (view.smallSites.has(site.id) ||
        (view.transit?.active &&
          view.v.zoom <= view.campusCamera(site).zoom * 1.05));
    if (view.transit?.hit(was.x, was.y, !!overview && pixels === 0)) return;
    if (site && overview && pixels <= (e.pointerType === "touch" ? 7 : 3)) {
      view.openCampus(site.id);
      return;
    }
    if (view.transit?.active && !view.transit.name) return;
    const id = view.hit(was.x, was.y);
    if (id && typeof id !== "string") {
      view.onRide?.(id);
      return;
    }
    if (id || view.venuePin || (view.f && !view.showNews && !view.ride))
      view.select(id);
  };
  el.addEventListener(
    "pointerdown",
    (e) => {
      if (!(e.target instanceof Element)) return;
      const marker = e.target.closest<MarkerElement>(markers);
      if (
        e.button !== 0 ||
        (!marker &&
          e.target.closest("button,a,select,input,dialog,.float-panel"))
      )
        return;
      if (m.size >= 2) return;
      if (!m.size) {
        if (view.destination || view.wheelTimer) {
          view.stopMotion();
          view.request();
        }
        refreshRect();
        gestureRect = frameRect;
      }
      if (!gestureRect) return;
      const [x, y] = pointerPosition(e, gestureRect);
      el.setPointerCapture(e.pointerId);
      const item = {
        marker,
        x,
        y,
        sx: x,
        sy: y,
        drag: false,
        noclick: m.size > 0,
      };
      for (const v of m.values()) v.noclick = true;
      m.set(e.pointerId, item);
      el.classList.add("moving");
      if (m.size === 2) {
        const [a, b] = m.values();
        if (!a || !b) return;
        pinch = {
          camera: { ...view.v },
          x: (a.x + b.x) / 2,
          y: (a.y + b.y) / 2,
          span: Math.hypot(a.x - b.x, a.y - b.y),
        };
      }
    },
    { signal },
  );
  el.addEventListener("pointermove", move, { signal });
  for (const n of ["pointerup", "pointercancel", "lostpointercapture"] as const)
    el.addEventListener(n, done, { signal });
  el.addEventListener(
    "dblclick",
    (e) => {
      if (
        !(e.target instanceof Element) ||
        e.target.closest("button,a,dialog,.float-panel")
      )
        return;
      const [x, y] = pointerPosition(e, frameRect);
      view.zoom(2, x, y);
    },
    { signal },
  );
  el.addEventListener(
    "wheel",
    (e) => {
      if (
        !(e.target instanceof Element) ||
        e.target.closest(".floatbar,.float-panel,dialog,#navtools,a,#ranges")
      )
        return;
      const [x, y] = pointerPosition(e, frameRect);
      e.preventDefault();
      view.wheel(e, x, y);
    },
    { passive: false, signal },
  );
  el.addEventListener(
    "keydown",
    (e) => {
      if (e.target !== el) return;
      const delta = KEYBOARD_PAN[e.key];
      if (delta) {
        view.pan(...delta);
        e.preventDefault();
      }
      if (["+", "=", "-", "Home"].includes(e.key)) {
        view.ctrl(e.key === "-" ? "minus" : e.key === "Home" ? "fit" : "plus");
        e.preventDefault();
      }
    },
    { signal },
  );
}

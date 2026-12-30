import type { MultiPolygon } from "@life-ustc/campus-map";
import { setContent } from "./content";
import { t } from "./language";
import type { Viewer } from "./map";
import { busStopName } from "./rules";
import { lineName, stationExit, stationName } from "./stations";
import { campusFull, esc } from "./ui";

export function bindPreview(
  view: Viewer,
  placeSummary: (id: string) => string,
  signal: AbortSignal,
) {
  const frame = view.frame;
  const tip = document.createElement("div");
  tip.className = "map-preview";
  tip.hidden = true;
  tip.setAttribute("aria-hidden", "true");
  const outline = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  outline.setAttribute("class", "hover-shape");
  outline.setAttribute("aria-hidden", "true");
  frame.append(outline, tip);
  let timer: ReturnType<typeof setTimeout> | undefined;
  let point: { x: number; y: number; target: Element } | null = null;
  let frameRect = frame.getBoundingClientRect();
  const refreshRect = () => {
    frameRect = frame.getBoundingClientRect();
  };
  const rectObserver = new ResizeObserver(refreshRect);
  rectObserver.observe(frame);
  signal.addEventListener("abort", () => rectObserver.disconnect(), {
    once: true,
  });
  window.addEventListener("scroll", refreshRect, {
    capture: true,
    passive: true,
    signal,
  });
  function hide() {
    const hadPreview = !!timer || !!point || !tip.hidden;
    clearTimeout(timer);
    timer = undefined;
    point = null;
    if (hadPreview && view.gpu?.hoverGroup) {
      view.gpu.highlight(null);
      view.request();
    }
    if (!tip.hidden) {
      tip.hidden = true;
      outline.replaceChildren();
      frame.classList.remove("has-preview");
    }
  }
  function show(x: number, y: number, target: Element) {
    if (
      view.inputs.size ||
      view.destination ||
      view.wheelTimer ||
      !view.visible ||
      !target.isConnected
    )
      return;
    const tag = target.closest<HTMLElement | SVGElement>("[data-do]");
    const area = view.campusAt(x, y, view.visible);
    const station = tag ? null : view.transit?.at(x, y, area.pixels === 0);
    if (station && !("s" in station)) return;
    const campus =
      tag?.dataset.do === "campus" && tag.dataset.v
        ? view.world.index[tag.dataset.v]
        : !tag &&
            !station &&
            area.pixels <= 3 &&
            area.site &&
            (view.smallSites?.has(area.site.id) || view.transit?.active)
          ? area.site
          : null;
    let text: string;
    let shape: MultiPolygon | undefined;
    let z = 0;
    if (campus) {
      text =
        "<b>" +
        esc(campusFull[campus.id]) +
        "</b><span>" +
        t("点击查看校区", "View campus") +
        "</span>";
      shape = campus.border;
    } else if (station) {
      text =
        "<b>" +
        esc(
          stationName(station.name) +
            (station.exit
              ? " · " +
                stationExit(station.exit) +
                (station.exit === "出入口" ? "" : t(" 口", "")) +
                (station.approx ? t("（方位示意）", " (approximate)") : "")
              : ""),
        ) +
        "</b><span>" +
        esc(
          station.closed
            ? t("未开放", "Closed")
            : Object.keys(station.s.tables).map(lineName).join(" · "),
        ) +
        "</span>";
    } else {
      const id = tag ? tag.dataset.v : area.pixels < 80 ? view.hit(x, y) : null;
      if (id && typeof id !== "string")
        text =
          "<b>" +
          esc(busStopName(id.dest)) +
          "</b><span>" +
          t("", "Departs ") +
          esc(id.depart) +
          t(" 发车", "") +
          "</span>";
      else {
        const f = id ? view.world.byId.get(id) : undefined;
        if (!f || f.anonymous || f.hidden || f.id === view.f?.id) return;
        text = placeSummary(f.id);
        if (!text) return;
        if (view.mode === "3d" && view.gpu?.highlight(f)) view.request();
        else if (!f.model) {
          shape = f.poly;
          z = f.h || 0;
        }
      }
    }
    if (shape) {
      const path = document.createElementNS(outline.namespaceURI, "path");
      path.setAttribute(
        "d",
        shape
          .flatMap((poly) =>
            poly.map(
              (ring) =>
                "M" +
                ring.map((p) => view.proj(p, z).join(",")).join("L") +
                "Z",
            ),
          )
          .join(""),
      );
      outline.replaceChildren(path);
    }
    setContent(tip, text);
    tip.hidden = false;
    frame.classList.add("has-preview");
    const w = tip.offsetWidth,
      h = tip.offsetHeight;
    const left = x + w + 22 < view.v.w ? x + 16 : x - w - 16;
    const top = y - h > 14 ? y - h - 12 : y + 18;
    tip.style.transform =
      "translate(" +
      Math.max(6, Math.min(view.v.w - w - 6, left)) +
      "px," +
      Math.max(6, Math.min(view.v.h - h - 6, top)) +
      "px)";
  }
  frame.addEventListener("pointermove", (e) => {
    const { target } = e;
    if (
      !(target instanceof Element) ||
      e.pointerType !== "mouse" ||
      e.buttons ||
      target.closest(
        "#room-layer,.floatbar,.float-panel,#navtools,#ranges,a",
      ) ||
      view.destination
    ) {
      hide();
      return;
    }
    const x = e.clientX - frameRect.left,
      y = e.clientY - frameRect.top;
    if (
      point &&
      Math.hypot(point.x - x, point.y - y) < 5 &&
      point.target === target
    )
      return;
    hide();
    point = { x, y, target };
    timer = setTimeout(() => {
      timer = undefined;
      show(x, y, target);
    }, 125);
  });
  for (const name of ["pointerdown", "pointerleave", "wheel"])
    frame.addEventListener(name, hide, { passive: true });
  window.addEventListener("blur", hide, { signal });
  view.clearPreview = hide;
}

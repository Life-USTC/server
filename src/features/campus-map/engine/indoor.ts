import { bounds, floorStep, type Point } from "@life-ustc/campus-map";
import type { BuildingPlan } from "../floor-schema";
import { t } from "./language";
import type { Viewer } from "./map";

type BuildingDimensions = { h: number; lv: number };
type FloorLevel = BuildingPlan[string];
type FacilityKind = NonNullable<FloorLevel["facilities"]>[number]["kind"];

export const floorHeight = (
  building: BuildingDimensions,
  level: string | number,
) => 0.32 + Number(level) * floorStep(building);

export const facilities = {
  entry: [t("入口", "Entrance"), "M-1 -5H4V5H-1 M-5 0H1 M-2 -3L1 0 -2 3"],
  stairs: [t("楼梯", "Stairs"), "M-5 4H-2V1H1V-2H4V-5"],
  lift: [
    t("电梯", "Elevator"),
    "M-3 4V-4 M-5 -2L-3 -4 -1 -2 M3 -4V4 M1 2L3 4 5 2",
  ],
};
export function facilitySymbol(kind: FacilityKind) {
  const [name, path] = facilities[kind];
  const mark = svg("g", {
    class: "facility " + kind,
    role: "img",
    "aria-label": name,
  });
  const title = svg("title", {});
  title.textContent = name;
  mark.append(
    title,
    svg("rect", { x: -9, y: -9, width: 18, height: 18, rx: 5 }),
    svg("path", {
      d: path,
      fill: "none",
      stroke: "white",
      "stroke-width": 1.7,
      "stroke-linejoin": "round",
      "stroke-linecap": "round",
    }),
  );
  return mark;
}

function svg<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attributes: Record<string, string | number>,
) {
  const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [name, value] of Object.entries(attributes))
    node.setAttribute(name, String(value));
  return node;
}
type FloorLayer = {
  k: number;
  floor: SVGGElement;
  labels: {
    text: SVGTextElement;
    shape: SVGGElement;
    code: string;
    center: string;
  }[];
  symbols: { node: SVGGElement; point: string }[];
  zoom?: number;
  cos?: number;
};

export function deck(
  f: BuildingDimensions & { indoor?: BuildingPlan },
  site: { origin: Point },
  level: string | number,
  room: string,
) {
  const group = svg("svg", {});
  group.id = "room-layer";
  const [x, y] = site.origin;
  const layers = new Map<string, FloorLayer>();
  function prepare(k: string) {
    const existing = layers.get(k);
    if (existing) return existing;
    const plan = f.indoor?.[k];
    if (!plan) return;
    const floor = svg("g", {});

    const lines = [plan.outline, ...plan.holes]
      .map((ring) => "M" + ring.map((p) => p.join(",")).join("L") + "Z")
      .join("");

    floor.append(
      svg("path", {
        "fill-rule": "evenodd",
        d: lines,
        class: "deck-edge",
        fill: "none",
        stroke: "#998e78",
        "stroke-width": 1.1,
        "vector-effect": "non-scaling-stroke",
      }),
    );
    const labels: FloorLayer["labels"] = [];
    for (const [code, r] of Object.entries(plan.rooms)) {
      const xs = r.ring.map(([x]) => x);
      const width = Math.max(...xs) - Math.min(...xs);
      const size = Math.min(1, width / (1.82 * code.length + 1.6));
      const shape = svg("g", {
        class: "room-shape",
        "data-do": "room",
        "data-v": code,
        "aria-label": code,
        role: "button",
        tabindex: -1,
      });
      const text = svg("text", {
        "font-size": size + "em",
        "text-anchor": "middle",
        "dominant-baseline": "central",
      });
      labels.push({ text, shape, code, center: r.center.join(" ") });
      text.textContent = code;
      shape.append(
        svg("polygon", { points: r.ring.map((p) => p.join(",")).join(" ") }),
        text,
      );
      floor.append(shape);
    }
    const [left, bottom, right, top] = bounds(plan.outline);
    const symbols = (plan.facilities || []).map(({ kind, p }) => {
      const node = facilitySymbol(kind);

      // Lift the badge clear of the 3D model. A leader keeps the anchor
      // unambiguous for adjacent amenities and exterior doors.
      let dx = 0,
        dy = kind === "lift" ? 1 : -1;
      if (kind === "entry") {
        const u = (2 * p[0] - left - right) / (right - left);
        const v = (2 * p[1] - top - bottom) / (top - bottom);
        if (Math.abs(u) > 0.7 && Math.abs(u) > Math.abs(v)) {
          dx = Math.sign(u);
          dy = 0;
        } else dy = v > 0.35 ? -1 : 1;
      }
      const leader = svg("path", {
        d: "M0 0L" + dx * 12 + " " + dy * 12,
        stroke: "#49616b",
        "stroke-width": 1.4,
      });
      const pin = svg("g", {});
      pin.append(leader, node);
      floor.append(pin);
      node.setAttribute(
        "transform",
        "translate(" + dx * 18 + " " + dy * 18 + ")",
      );
      return { node: pin, point: p.join(" ") };
    });
    floor.style.display = "none";
    floor.dataset.level = k;
    group.append(floor);
    const layer: FloorLayer = { k: +k, floor, labels, symbols };
    layers.set(k, layer);
    return layer;
  }
  let active: FloorLayer | undefined;
  let selected: SVGGElement | undefined;
  function select(next: string | number, code: string) {
    const layer = prepare(String(next));
    if (!layer) return;
    selected?.classList.remove("current");
    if (active !== layer) {
      if (active) {
        active.floor.setAttribute("aria-hidden", "true");
        for (const { shape } of active.labels)
          shape.setAttribute("tabindex", "-1");
      }
      active = layer;
      level = next;
      active.floor.setAttribute("aria-hidden", "false");
      for (const { shape } of active.labels)
        shape.setAttribute("tabindex", "0");
    }
    selected = active.labels.find((label) => label.code === code)?.shape;
    selected?.classList.add("current");
  }
  select(level, room);
  group.style.pointerEvents = "none";
  return {
    group,
    select,
    draw(view: Pick<Viewer, "v" | "proj">, z: number, progress: number) {
      const zoom = view.v.zoom;
      const cos = Math.cos(view.v.tilt);
      for (const layer of layers.values()) {
        const { k, floor } = layer;
        const d = progress - k,
          fade = Math.min(1, Math.max(0, (0.5 - Math.abs(d)) * 3.2));
        floor.style.display = fade ? "" : "none";
        if (!fade) continue;
        // Keep lettering and pictograms upright in screen space. During a pan
        // the entire floor moves via one group transform.
        if (layer.cos !== cos) {
          for (const { text, center } of layer.labels)
            text.setAttribute(
              "transform",
              "translate(" + center + ") scale(1 " + -1 / cos + ")",
            );
        }
        if (layer.zoom !== zoom || layer.cos !== cos) {
          const size = Math.min(1, 0.18 * zoom);
          for (const { node, point } of layer.symbols)
            node.setAttribute(
              "transform",
              "translate(" +
                point +
                ") scale(" +
                size / zoom +
                " " +
                -size / (zoom * cos) +
                ")",
            );
          layer.zoom = zoom;
          layer.cos = cos;
        }
        const lift = d < 0 ? d * d * (3 + 2 * d) : 0;
        const [u, v] = view.proj(
          [x, y],
          z + (k - Number(level) + lift * 1.75) * floorStep(f),
        );
        floor.setAttribute(
          "transform",
          "translate(" +
            u +
            " " +
            (v - lift * 32) +
            ") scale(" +
            zoom +
            " " +
            -zoom * cos +
            ")",
        );
        floor.style.opacity = String(fade);
      }
      group.style.fontSize = Math.min(2.38, 15 / zoom) + "px";
    },
  };
}

export type FloorDeck = ReturnType<typeof deck>;

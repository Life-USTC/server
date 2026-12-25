function svg(tag, attributes) {
  const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [name, value] of Object.entries(attributes))
    node.setAttribute(name, String(value));
  return node;
}
export function deck(f, site, level, room) {
  const group = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  group.id = "room-layer";
  const [x, y] = site.origin;
  const layers = Object.entries(f.indoor).map(([k, plan]) => {
    const floor = document.createElementNS(group.namespaceURI, "g");
    const active = k === String(level);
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
    for (const [code, r] of Object.entries(plan.rooms)) {
      const xs = r.ring.map(([x]) => x);
      const size = Math.min(1, (Math.max(...xs) - Math.min(...xs)) / 8.6);
      const shape = svg("g", {
        class: code === room ? "room-shape current" : "room-shape",
        "data-do": "room",
        "data-v": code,
        "aria-label": code,
        role: "button",
        tabindex: active ? 0 : -1,
      });
      const text = svg("text", {
        "font-size": size + "em",
        "text-anchor": "middle",
        "dominant-baseline": "central",
        transform: "translate(" + r.center.join(" ") + ") scale(1 -1)",
      });
      text.textContent = code;
      shape.append(
        svg("polygon", { points: r.ring.map((p) => p.join(",")).join(" ") }),
        text,
      );
      floor.append(shape);
    }
    floor.style.display = "none";
    floor.dataset.level = k;
    floor.setAttribute("aria-hidden", String(!active));
    group.append(floor);
    return { k: +k, floor };
  });
  group.style.pointerEvents = "none";
  return {
    group,
    draw(view, z, progress) {
      const zoom = view.v.zoom;
      for (const { k, floor } of layers) {
        const d = progress - k,
          fade = Math.min(1, Math.max(0, (0.5 - Math.abs(d)) * 3.2));
        floor.style.display = fade ? "" : "none";
        if (!fade) continue;
        const lift = d < 0 ? d * d * (3 + 2 * d) : 0;
        const [u, v] = view.proj(
          [x, y],
          z + ((k - level + lift * 1.75) * f.h) / f.lv,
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
            -zoom * Math.cos(view.v.tilt) +
            ")",
        );
        floor.style.opacity = fade;
      }
      group.style.fontSize = Math.min(2.38, 15 / zoom) + "px";
    },
  };
}

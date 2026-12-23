import { setContent } from "./content.js";
import { $, btn, esc, iBtn } from "./ui.js";
export function floorControls({ st, R, view, signal, current }) {
  function updateCutaway(f) {
    const level = st.floor,
      plan = R[f?.id]?.floors?.[level],
      old = $("#floor-view:not(.restore-roof)");
    if (
      !plan ||
      st.tab !== "places" ||
      st.story ||
      st.query ||
      (st.room && !plan.rooms[st.room])
    ) {
      if (old) {
        old.inert = true;
        old.classList.add("restore-roof");
        old
          .animate(
            [{ opacity: 1 }, { opacity: 0, transform: "translateY(-28px)" }],
            {
              duration: matchMedia("(prefers-reduced-motion: reduce)").matches
                ? 0
                : 230,
            },
          )
          .finished.then(() => old.remove());
      }
      return;
    }
    const key = [f.id, level, st.room].join("/");
    if (old?.dataset.key === key) return;
    $("#floor-view.restore-roof")?.remove();
    const root = document.createElement("section");
    root.id = "floor-view";
    root.className = "float-panel";
    root.dataset.key = key;
    root.dataset.level = level;
    const floors = Object.keys(R[f.id].floors).sort(
      (a, b) => Number(b) - Number(a),
    );
    setContent(
      root,
      "<header><strong>" +
        esc(st.room || f.name) +
        " · " +
        esc(level) +
        "F</strong>" +
        iBtn(
          "export-floor",
          "",
          "FileDown",
          "保存楼层定位图",
          "circle-button",
        ) +
        iBtn("floor-close", "", "X", "返回建筑", "circle-button") +
        "</header>" +
        '<nav aria-label="切换楼层">' +
        floors
          .map((k) =>
            btn(
              "floor",
              k,
              k + "F",
              "floor-button" + (level === k ? " on" : ""),
              "查看 " + k + " 层",
              'aria-pressed="' + (level === k) + '"',
            ),
          )
          .join("") +
        "</nav>",
    );
    root.classList.add("map-floors");
    if (old) old.replaceWith(root);
    else $("#mapview").append(root);
  }
  async function exportFloor() {
    if (view.deck) {
      while (
        !signal.aborted &&
        view.deck &&
        (view.gpu?.transitioning || view.destination)
      )
        await new Promise(requestAnimationFrame);
      if (signal.aborted || !view.deck) return;
      const canvas = document.createElement("canvas"),
        v = view.v;
      canvas.width = v.w * 2;
      canvas.height = v.h * 2;
      const c = canvas.getContext("2d");
      c.scale(2, 2);
      view.draw();
      c.drawImage(view.context.c.canvas, 0, 0, v.w, v.h);
      c.drawImage(view.mode === "3d" ? view.gl : view.paper, 0, 0, v.w, v.h);
      const bounds = view.frame.getBoundingClientRect();
      for (const text of view.deck.group.querySelectorAll("text")) {
        const r = text.getBoundingClientRect();
        if (!r.width) continue;
        c.fillStyle = text.textContent === st.room ? "#fff" : "#143840";
        c.textAlign = "center";
        c.textBaseline = "middle";
        c.font = "bold " + Math.min(15, 2.38 * v.zoom) + "px sans-serif";
        c.fillText(
          text.textContent,
          r.x - bounds.left + r.width / 2,
          r.y - bounds.top + r.height / 2,
        );
      }
      const a = document.createElement("a");
      a.href = canvas.toDataURL();
      a.download = (st.room || current().name + "-" + st.floor + "F") + ".png";
      a.click();
      return;
    }
  }

  return { updateCutaway, exportFloor };
}

import { setContent } from "./content.js";
import { $, btn, esc, iBtn } from "./ui.js";
export function floorControls({ st, R }) {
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
    const key = [f.id, level].join("/");
    const title = (st.room || f.name) + " · " + level + "F";
    if (old?.dataset.key === key) {
      old.querySelector("header strong").textContent = title;
      return;
    }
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
        esc(title) +
        "</strong>" +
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
  return { updateCutaway };
}

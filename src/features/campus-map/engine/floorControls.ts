import type { BuildingPlan } from "../floor-schema";
import { floorAccess } from "./access";
import type { MapData, MapFeature, MapState } from "./atlas-types";
import { setContent } from "./content";
import { facilities, facilitySymbol } from "./indoor";
import { t } from "./language";
import type { Viewer } from "./map";
import { btn, esc, iBtn, icon, placeTitle, url } from "./ui";

const infoLabel = t("楼层说明", "Floor information");

function showInfo(
  frame: HTMLElement,
  id: string,
  level: string,
  title: string,
  plan?: BuildingPlan[string],
) {
  const { notes, sources } = floorAccess(id, level);
  const dialog = document.createElement("dialog");
  dialog.className = "floor-info";
  dialog.setAttribute("aria-labelledby", "floor-info-heading");
  const close = t("关闭", "Close");
  setContent(
    dialog,
    '<div class="info-heading"><h2 id="floor-info-heading">' +
      infoLabel +
      '</h2><button type="button" class="circle-button" aria-label="' +
      close +
      '">' +
      icon("X") +
      "</button></div><strong>" +
      esc(title) +
      '</strong><div class="floor-legend"></div>' +
      notes.map((note) => "<p>" + esc(note) + "</p>").join("") +
      '<p class="plan-caution">' +
      t(
        "楼层与设施为示意，未标注的设施位置尚未核实。通行请以现场标识为准。",
        "Floor layouts and markers are approximate. Unmarked facilities have no verified location. Follow signs on site.",
      ) +
      "</p><h3>" +
      t("资料来源", "Sources") +
      "</h3>" +
      sources.map((item) => url(item.url, item.label)).join(""),
  );
  const legend = dialog.querySelector(".floor-legend");
  for (const kind of new Set(plan?.facilities?.map((f) => f.kind))) {
    const item = document.createElement("span");
    const symbol = document.createElementNS(
      "http://www.w3.org/2000/svg",
      "svg",
    );
    symbol.setAttribute("viewBox", "-10 -10 20 20");
    symbol.setAttribute("aria-hidden", "true");
    symbol.append(facilitySymbol(kind));
    item.append(symbol, facilities[kind][0]);
    legend?.append(item);
  }
  dialog
    .querySelector("button")
    ?.addEventListener("click", () => dialog.close());
  dialog.addEventListener("click", (e) => {
    if (e.target === dialog && !dialog.matches(":hover")) dialog.close();
  });
  dialog.addEventListener("close", () => dialog.remove(), { once: true });
  frame.append(dialog);
  dialog.showModal();
}

export function floorControls({
  st,
  R,
  view,
}: {
  st: Pick<MapState, "floor" | "tab" | "story" | "query" | "room" | "mode">;
  R: MapData["rooms"];
  view: Viewer;
}) {
  const { frame } = view;
  function updateCutaway(f: MapFeature | null | undefined) {
    const level = st.floor;
    const building = f ? R[f.id] : undefined;
    const plan = building?.floors[level];
    const old = frame.querySelector<HTMLElement>(
      "#floor-view:not(.restore-roof)",
    );
    if (
      !f ||
      !building ||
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
    const key = [f.id, level, st.mode].join("/");
    const floorTitle = placeTitle(f) + " · " + level + "F";
    const title = st.room ? st.room + " · " + level + "F" : floorTitle;
    if (old?.dataset.key === key) {
      const heading = old.querySelector("header strong");
      if (heading) heading.textContent = title;
      return;
    }
    frame.querySelector("#floor-view.restore-roof")?.remove();
    const root = document.createElement("section");
    root.id = "floor-view";
    root.className = "float-panel";
    root.dataset.key = key;
    root.dataset.level = level;
    const floors = Object.keys(building.floors).sort(
      (a, b) => Number(b) - Number(a),
    );
    setContent(
      root,
      '<div class="floor-stack"><header><strong>' +
        esc(title) +
        "</strong>" +
        iBtn(
          "floor-close",
          "",
          "X",
          t("返回建筑", "Back to building"),
          "circle-button",
        ) +
        "</header>" +
        '<nav aria-label="' +
        t("切换楼层", "Choose a floor") +
        '">' +
        floors
          .map((k) =>
            btn(
              "floor",
              k,
              k + "F",
              "floor-button" + (level === k ? " on" : ""),
              t("查看 " + k + " 层", "View floor " + k),
              'aria-pressed="' + (level === k) + '"',
            ),
          )
          .join("") +
        '</nav></div><div class="floor-tools">' +
        iBtn(
          "map",
          "fit",
          "Scan",
          t("查看整层", "Fit floor"),
          "circle-button",
        ) +
        (st.mode === "3d"
          ? '<button type="button" class="circle-button floor-angle"></button>'
          : "") +
        '<button type="button" class="circle-button floor-guide" aria-label="' +
        infoLabel +
        '" title="' +
        infoLabel +
        '">' +
        icon("Info", 19) +
        "</button></div>",
    );
    root.querySelector(".floor-guide")?.addEventListener("click", () => {
      showInfo(
        frame,
        f.id,
        level,
        floorTitle,
        view.world.byId.get(f.id)?.indoor?.[level],
      );
    });
    const angle = root.querySelector<HTMLButtonElement>(".floor-angle");
    if (angle) {
      const updateAngle = () => {
        const name = view.flatFloor
          ? t("立体视图", "3D floor view")
          : t("俯视图", "Top-down view");
        angle.setAttribute("aria-label", name);
        angle.title = name;
        setContent(angle, icon(view.flatFloor ? "Box" : "Layers2", 19));
      };
      updateAngle();
      angle.addEventListener("click", () => {
        if (!view.deck) return;
        view.flatFloor = !view.flatFloor;
        view.fitFloor(true, st.room);
        updateAngle();
      });
    }
    root.classList.add("map-floors");
    if (old) old.replaceWith(root);
    else frame.append(root);
    // Keep the active level in view on short screens, without scrolling the page.
    const nav = root.querySelector("nav");
    const current = nav?.querySelector<HTMLElement>(".on");
    if (nav && current && nav.scrollHeight > nav.clientHeight) {
      nav.scrollTop =
        current.getBoundingClientRect().top -
        nav.getBoundingClientRect().top -
        (nav.clientHeight - current.offsetHeight) / 2;
    }
  }
  return { updateCutaway };
}

import type { MapFeature } from "./atlas-types";
import { english, t } from "./language";
import { btn, esc, icon, placeTitle } from "./ui";
export const placeName = (feature: MapFeature) =>
  english ? placeTitle(feature) : feature.name;
export const joinNames = (names: string[]) => names.join(t("、", ", "));
export const floorLabel = (floor: number | string) =>
  t(floor + " 层", "Floor " + floor);
export const countLabel = (
  count: number,
  zhUnit: string,
  enUnit: string,
  enPlural = enUnit + "s",
) => count + t(zhUnit, " " + (count === 1 ? enUnit : enPlural));
export function links(anchors: (string | false | undefined | null)[]) {
  const a = anchors.filter(Boolean);
  return a.length ? '<div class="anchors">' + a.join("") + "</div>" : "";
}
export function section(title: string, body: string, extra = "", klass = "") {
  return (
    '<section class="block ' +
    klass +
    '"><div class="section-title"><h3>' +
    title +
    "</h3>" +
    extra +
    "</div>" +
    body +
    "</section>"
  );
}
export function note(body: string, ic = "Info", cls = "") {
  return (
    '<div class="note ' +
    cls +
    '">' +
    icon(ic, 15) +
    "<span>" +
    body +
    "</span></div>"
  );
}
export function hint(text: string, more = "") {
  return '<p class="description">' + esc(text) + "</p>" + more;
}

export function badge(text: string | number, cls = "neutral") {
  return '<span class="badge ' + cls + '">' + esc(text) + "</span>";
}
export const quickRow = (
  a: string,
  v: string | number,
  ic: string,
  t: string,
  detail = "",
  suffix = "",
) =>
  btn(
    a,
    v,
    icon(ic, 17) +
      "<span><b>" +
      esc(t) +
      "</b>" +
      (detail ? "<small>" + esc(detail) + "</small>" : "") +
      "</span>" +
      (suffix ? "<em>" + esc(suffix) + "</em>" : "") +
      icon("ChevronRight", 14),
    "slim-row",
  );
export const infoLine = (k: string, body: string) =>
  body
    ? '<div class="fact"><span>' +
      esc(k) +
      "</span><div>" +
      body +
      "</div></div>"
    : "";

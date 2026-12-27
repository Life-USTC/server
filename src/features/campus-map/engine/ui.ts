import services from "../data/services.json";
import { icon } from "./icons";
import { english, t } from "./language";
import {
  englishCampuses,
  englishName,
  englishPlace,
  type NamedPlace,
  shortEnglishPlace,
} from "./names";
import policy from "./venue-data";

export { $, $$, requiredElement } from "./dom";
export { icon } from "./icons";

const escapedCharacters: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};
export const esc = (value: unknown) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (character) => escapedCharacters[character],
  );
export const attr = esc;
export { clean } from "./room-code";
export const url = (
  href: string | null | undefined,
  label: unknown,
  klass = "text-link",
  ic: string | null | undefined = "ArrowUpRight",
) =>
  /^(?:https:\/\/|\/(?![/\\]))/.test(href || "")
    ? '<a href="' +
      attr(href) +
      '" class="' +
      klass +
      '" target="_blank" rel="noopener noreferrer">' +
      esc(label) +
      icon(ic, 14) +
      "</a>"
    : "";
export const btn = (
  action: string,
  value: unknown,
  body: string,
  klass = "",
  aria: string | null | undefined = "",
  extra = "",
) =>
  '<button type="button" class="' +
  klass +
  '" data-do="' +
  attr(action) +
  '" data-v="' +
  attr(value) +
  '" ' +
  (aria ? 'title="' + attr(aria) + '" aria-label="' + attr(aria) + '" ' : "") +
  extra +
  ">" +
  body +
  "</button>";
export const iBtn = (
  action: string,
  val: unknown,
  ico: string | null | undefined,
  title?: string | null,
  klass = "tool",
) => btn(action, val, icon(ico, 19), klass, title);
type Category = [label: string, icon: string, color: string];
type CategoryKey = string | null | undefined;

export const categories: Record<string, Category | undefined> = {
  all: ["全部", "Layers", "#236f67"],
  class: ["教室", "GraduationCap", "#086b64"],
  library: ["图书馆", "LibraryBig", "#345c85"],
  food: ["餐饮", "Utensils", "#a05a1e"],
  gate: ["出入口", "DoorOpen", "#66628e"],
  publicStop: ["公交站", "BusFront", "#637298"],
  bus: ["校车站", "BusFront", "#126082"],
  sport: ["运动", "Dumbbell", "#307a5b"],
  clinic: ["医疗", "Hospital", "#aa4f55"],
  shop: ["商业", "Store", "#995840"],
  service: ["生活", "Store", "#995840"],
  culture: ["展馆", "Landmark", "#625390"],
  home: ["宿舍", "Home", "#815e4b"],
  building: ["楼宇", "Building2", "#455e6a"],
  landmark: ["景观", "TreePine", "#44845f"],
  road: ["道路", "Route", "#25786d"],
  guess: ["候选轮廓", "ScanLine", "#8f6e34"],
  other: ["设施", "MapPin", "#566774"],
};
export const matchesCategory = (
  f: { cat?: CategoryKey; external?: boolean; name: string },
  cat: CategoryKey,
) =>
  cat === "shop"
    ? !!f.external ||
      (f.cat === "service" &&
        /超市|便利店|眼镜|洗衣|水果|打印店|用品店|书店|理发|发型|中国移动|中国电信|糕点/.test(
          f.name,
        ))
    : f.cat === cat;
const englishCategories: Record<string, string | undefined> = {
  all: "All",
  class: "Classrooms",
  library: "Libraries",
  food: "Dining",
  gate: "Entrances",
  publicStop: "City Bus Stops",
  bus: "Shuttle Stops",
  sport: "Sports",
  clinic: "Health",
  shop: "Shops",
  service: "Services",
  culture: "Exhibits",
  home: "Housing",
  building: "Buildings",
  landmark: "Landmarks",
  road: "Roads",
  guess: "Estimated Footprints",
  other: "Facilities",
};
function category(key: CategoryKey) {
  return key && Object.hasOwn(categories, key) ? categories[key] : undefined;
}
export const categoryNames = (cat: CategoryKey): [string, string] => [
  category(cat)?.[0] || "地点",
  (cat && Object.hasOwn(englishCategories, cat) && englishCategories[cat]) ||
    "Places",
];
export const catName = (cat: CategoryKey) => t(...categoryNames(cat));
export const catIcon = (cat: CategoryKey) => category(cat)?.[1] || "MapPin";
export const catColor = (cat: CategoryKey) => category(cat)?.[2] || "#4d665f";
export const placeGlyph = (cat: CategoryKey, cls = "") =>
  '<span class="cat-icon ' +
  cls +
  '" style="--cat:' +
  catColor(cat) +
  '">' +
  icon(catIcon(cat), 19) +
  "</span>";
const areas: Record<
  string,
  { name: string; short: string; map: boolean } | undefined
> = services.areas;
export const campusNames = (key: string | null | undefined) => {
  if (!key) return [];
  const area = areas[key];
  return area ? [area.short, area.name, ...(englishCampuses[key] || [])] : [];
};
export const shortName = Object.fromEntries(
  Object.entries(services.areas).map(([k, a]) => [
    k,
    t(a.short, englishCampuses[k]?.[1] ?? a.short),
  ]),
);
export const areaOrder = Object.keys(areas).filter((k) => areas[k]?.map);
export const campusFull = Object.fromEntries(
  Object.entries(services.areas).map(([k, a]) => [
    k,
    t(a.name, englishCampuses[k]?.[0] ?? a.name),
  ]),
);
export function placeTitle(f: NamedPlace & { kind?: string }) {
  if (english) return englishPlace(f);
  const number = f.kind === "building" && f.name.match(/^(\d+)#$/);
  return number
    ? [shortName[f.campus ?? ""], number[1] + " 号楼"].filter(Boolean).join(" ")
    : f.name;
}
type LabelFeature = NamedPlace & { id: string; publicStop?: boolean };
const englishLabels = new WeakMap<LabelFeature, string>();
const shortLabels: Record<string, string | undefined> = policy.shortLabels;

export function labelOf(f: LabelFeature) {
  if (!english) return chineseLabel(f);
  const cached = englishLabels.get(f);
  if (cached !== undefined) return cached;
  const label = f.publicStop
    ? englishName(f.name)
    : shortEnglishPlace(f, shortLabels[f.id] || f.name);
  englishLabels.set(f, label);
  return label;
}
export function chineseLabel(f: LabelFeature) {
  if (f.publicStop) return f.name;
  return (
    shortLabels[f.id] ||
    f.name
      .replace(/^中国科学技术大学|^中科大/, "")
      .replace("（正门）", "")
      .replace(" · 建筑出入口", "入口")
  );
}
export const snapshot = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Asia/Shanghai",
}).format(new Date());
export const scopeKey = (k: string | null | undefined) =>
  shortName[k ?? ""] || t("校区", "Campus");
export function linkBlock(href: string | null | undefined, label: unknown) {
  return url(href, label, "plain-link", "ExternalLink");
}

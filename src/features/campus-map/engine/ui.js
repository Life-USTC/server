import {
  Armchair,
  ArrowDown,
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  ArrowUpDown,
  ArrowUpRight,
  BellRing,
  BookOpen,
  BookOpenCheck,
  Box,
  Building2,
  BusFront,
  CalendarCheck,
  CalendarClock,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsUpDown,
  ChevronUp,
  CircleCheck,
  CircleHelp,
  Clock3,
  Coffee,
  Compass,
  DoorClosed,
  DoorOpen,
  Dumbbell,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  Footprints,
  Globe2,
  GraduationCap,
  Hand,
  History,
  Home,
  Hospital,
  Info,
  Landmark,
  Laptop,
  Layers,
  Layers2,
  LibraryBig,
  LoaderCircle,
  Locate,
  LocateFixed,
  Map as MapIcon,
  MapPin,
  MapPinCheck,
  MapPinned,
  Maximize,
  Menu,
  Minus,
  Mountain,
  MousePointer2,
  Navigation,
  NotebookText,
  Origami,
  PanelLeftClose,
  PanelLeftOpen,
  Pin,
  Plane,
  Plus,
  RefreshCw,
  Route,
  Scan,
  ScanLine,
  ScanSearch,
  School,
  Search,
  SearchX,
  Shapes,
  SlidersHorizontal,
  Split,
  SquareArrowOutUpRight,
  SquareMousePointer,
  Star,
  Store,
  Sun,
  TrainFront,
  TreePine,
  TriangleAlert,
  University,
  Utensils,
  View,
  Waypoints,
  X,
  ZoomIn,
} from "lucide";
import services from "../data/services.json";
import { english, t } from "./language.js";
import {
  englishCampuses,
  englishName,
  englishPlace,
  shortEnglishPlace,
} from "./names.js";
import policy from "./venue-data.js";

const glyphs = {
  Map: MapIcon,
  MapPin,
  MapPinned,
  Compass,
  LocateFixed,
  Box,
  Layers,
  Layers2,
  Search,
  Menu,
  School,
  LibraryBig,
  Hospital,
  DoorOpen,
  BusFront,
  Coffee,
  Utensils,
  ArrowUpRight,
  ArrowRight,
  ArrowLeft,
  ArrowUpDown,
  ArrowLeftRight,
  TrainFront,
  Clock3,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ChevronDown,
  ChevronsUpDown,
  Plus,
  Minus,
  X,
  Building2,
  Landmark,
  Dumbbell,
  Home,
  Store,
  TreePine,
  Mountain,
  Navigation,
  View,
  Scan,
  MousePointer2,
  Info,
  Route,
  SlidersHorizontal,
  TriangleAlert,
  CircleCheck,
  Check,
  Eye,
  EyeOff,
  BellRing,
  CalendarClock,
  BookOpen,
  CircleHelp,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
  ExternalLink,
  GraduationCap,
  Footprints,
  Sun,
  FileText,
  Globe2,
  DoorClosed,
  ScanLine,
  Plane,
  MapPinCheck,
  Hand,
  SearchX,
  Star,
  Armchair,
  History,
  CalendarCheck,
  SquareArrowOutUpRight,
  ZoomIn,
  ScanSearch,
  Split,
  Maximize,
  SquareMousePointer,
  ArrowDown,
  University,
  Laptop,
  Locate,
  Waypoints,
  Pin,
  Origami,
  NotebookText,
  Shapes,
  LoaderCircle,
  BookOpenCheck,
};
export function icon(key, size = 18, klass = "") {
  const g = glyphs[key] || glyphs.MapPin;
  return (
    '<svg aria-hidden="true" class="ico ' +
    klass +
    '" width="' +
    size +
    '" height="' +
    size +
    '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round">' +
    g
      .map(
        ([elem, attrs]) =>
          "<" +
          elem +
          " " +
          Object.entries(attrs)
            .map(([k, v]) => k + '="' + v + '"')
            .join(" ") +
          "/>",
      )
      .join("") +
    "</svg>"
  );
}
export const $ = (s) =>
  s === "#atlas"
    ? document.getElementById("atlas")
    : document.getElementById("atlas")?.querySelector(s);
export const $$ = (s) =>
  Array.from(document.getElementById("atlas").querySelectorAll(s));
export const esc = (v) =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (x) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        x
      ],
  );
export const attr = esc;
export { clean } from "./room-code.js";
export const url = (href, label, klass = "text-link", ic = "ArrowUpRight") =>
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
export const btn = (action, value, body, klass = "", aria = "", extra = "") =>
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
export const iBtn = (action, val, ico, title, klass = "tool") =>
  btn(action, val, icon(ico, 19), klass, title);
export const categories = {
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
export const matchesCategory = (f, cat) =>
  cat === "shop"
    ? f.external ||
      (f.cat === "service" &&
        /超市|便利店|眼镜|洗衣|水果|打印店|用品店|书店|理发|发型|中国移动|中国电信|糕点/.test(
          f.name,
        ))
    : f.cat === cat;
const englishCategories = {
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
export const categoryNames = (cat) => [
  categories[cat]?.[0] || "地点",
  englishCategories[cat] || "Places",
];
export const catName = (cat) => t(...categoryNames(cat));
export const catIcon = (cat) => categories[cat]?.[1] || "MapPin";
export const catColor = (cat) => categories[cat]?.[2] || "#4d665f";
export const placeGlyph = (cat, cls = "") =>
  '<span class="cat-icon ' +
  cls +
  '" style="--cat:' +
  catColor(cat) +
  '">' +
  icon(catIcon(cat), 19) +
  "</span>";
const { areas } = services;
export const campusNames = (key) => {
  const area = areas[key];
  return area ? [area.short, area.name, ...(englishCampuses[key] || [])] : [];
};
export const shortName = Object.fromEntries(
  Object.entries(areas).map(([k, a]) => [
    k,
    t(a.short, englishCampuses[k]?.[1] ?? a.short),
  ]),
);
export const areaOrder = Object.keys(areas).filter((k) => areas[k].map);
export const campusFull = Object.fromEntries(
  Object.entries(areas).map(([k, a]) => [
    k,
    t(a.name, englishCampuses[k]?.[0] ?? a.name),
  ]),
);
export const osmUrl = (f) => {
  const k = f.osm || f.id;
  const what = { w: "way", n: "node", r: "relation" }[k[0]];
  return what && /^[wnr][0-9]+$/.test(k)
    ? "https://www.openstreetmap.org/" + what + "/" + k.slice(1)
    : "";
};
export const fmtBytes = (n) =>
  n < 1024
    ? Math.round(n) + " B"
    : n < 1e6
      ? Math.ceil(n / 1024) + " KB"
      : (n / 1e6).toFixed(1) + " MB";
export function placeTitle(f) {
  if (english) return englishPlace(f);
  const number = f.kind === "building" && f.name.match(/^(\d+)#$/);
  return number
    ? [shortName[f.campus], number[1] + " 号楼"].filter(Boolean).join(" ")
    : f.name;
}
const englishLabels = new WeakMap();
export function labelOf(f) {
  if (!english) return chineseLabel(f);
  const cached = englishLabels.get(f);
  if (cached !== undefined) return cached;
  const label = f.publicStop
    ? englishName(f.name)
    : shortEnglishPlace(f, policy.shortLabels[f.id] || f.name);
  englishLabels.set(f, label);
  return label;
}
export function chineseLabel(f) {
  if (f.publicStop) return f.name;
  return (
    policy.shortLabels[f.id] ||
    f.name
      .replace(/^中国科学技术大学|^中科大/, "")
      .replace("（正门）", "")
      .replace(" · 建筑出入口", "入口")
  );
}
export const snapshot = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Asia/Shanghai",
}).format(new Date());
export const scopeKey = (k) => shortName[k] || t("校区", "Campus");
export function linkBlock(href, label) {
  return url(href, label, "plain-link", "ExternalLink");
}

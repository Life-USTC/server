import { english } from "./language";
import { stations } from "./network-data";

// Use standard English destinations where a direct translation is clearer.
// Other names follow the romanization in the linked MetroMan station list.
const stationLabels: Record<string, string> = {
  安农大: "Anhui Agricultural University",
  安大磬苑校区: "Anhui University Qingyuan Campus",
  北城高铁站: "Beicheng High-Speed Railway Station",
  滨湖会展中心: "Binhu Convention Center",
  中国科大东区: "USTC East Campus",
  合工大南区: "HFUT South Campus",
  合肥大剧院: "Hefei Grand Theater",
  合肥火车站: "Hefei Railway Station",
  合肥南站: "Hefei South Railway Station",
  合肥西站: "Hefei West Railway Station",
  工大翡翠湖校区: "HFUT Feicuihu Campus",
  肥东站: "Feidong Railway Station",
  南站南广场: "South Railway Station South Plaza",
  科大先研院: "USTC Institute of Advanced Technology",
  量子科学中心: "Quantum Science Center",
  省博物院: "Anhui Museum",
  新桥2号航站楼: "Xinqiao Terminal 2",
  三里庵: "Sanli'an",
  长安集: "Chang'anji",
  天鹅湖: "Swan Lake",
  天鹅湖东: "Swan Lake East",
  安医一附院南区: "AMU First Hospital South",
  安医一附院北区: "AMU First Hospital North",
  安医大二附院: "AMU Second Hospital",
  省中医院西区: "Anhui TCM Hospital West",
  省儿童医院新区: "Anhui Children's Hospital New Campus",
  市儿童医院: "Hefei Children's Hospital",
  市第三医院: "Hefei Third Hospital",
  省立医院北区: "Anhui Provincial Hospital North",
  省文化和非遗馆: "Anhui Culture and Heritage Center",
};
const segments: Record<string, string> = {
  dadao: "Avenue",
  gongyuan: "Park",
  lu: "Road",
  guangchang: "Square",
};
const romanized = new Map<string, string>();
export function englishStationName(name: string) {
  if (Object.hasOwn(stationLabels, name)) return stationLabels[name];
  const cached = romanized.get(name);
  if (cached !== undefined) return cached;
  const slug = stations[name]?.url?.split("/").at(-1);
  const label =
    slug
      ?.split("-")
      .map(
        (part) =>
          segments[part] || part.charAt(0).toUpperCase() + part.slice(1),
      )
      .join(" ") || name;
  if (slug) romanized.set(name, label);
  return label;
}
export const stationName = (name: string) =>
  english ? englishStationName(name) : name;
export const lineNumber = (line: string) => line.replace(/号?线$/, "");
export const lineName = (line: string) =>
  english ? "Line " + lineNumber(line) : line;
export function stationExit(ref?: string) {
  if (!english) return ref || "出入口";
  return ref && ref !== "出入口" ? "Exit " + ref : "Entrance / exit";
}

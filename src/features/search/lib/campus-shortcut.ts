import { busJourneyHref } from "@/features/bus/lib/bus-journey-url";

// Stable public stop IDs, checked against the published fallback in tests.
const stops = new Map([
  ["东区", 1],
  ["西区", 2],
  ["北区", 3],
  ["南区", 4],
  ["先研院", 5],
  ["高新", 6],
  ["太湖路园区", 7],
  ["国金院", 8],
  ["高新南门", 9],
]);

export function campusShortcut(query: string) {
  const text = query.trim().toLowerCase().replace(/\s+/g, "");
  if (/^(校车|班车|校车时刻表|班车时刻表|shuttle|bus|shuttlebus)$/.test(text))
    return { key: "shuttleTimetable", href: "/catalog/bus" } as const;
  if (/^(我的)?(课表|课程表|日程|日历|schedule|timetable|calendar)$/.test(text))
    return { key: "calendar", href: "/workspace/calendar" } as const;
  if (/^(我的)?(作业|未完成作业|homework|assignments)$/.test(text))
    return { key: "homework", href: "/workspace/homeworks" } as const;
  if (/^(教室|空教室|自习室|教室地图|classroom|emptyclassroom)$/.test(text))
    return { key: "roomsMap", href: "/campus/map" } as const;
  const m =
    /^(?:校车|班车)?从?(.+?)(?:到|至|→|->)(.+?)(?:的?校车|的?班车)?$/.exec(
      text,
    );
  if (!m) return;
  const stop = (label: string) =>
    stops.get(
      label
        .replace(/^([东西南北])校区$/, "$1区")
        .replace(/^高新校?区$/, "高新"),
    );
  const from = stop(m[1]),
    to = stop(m[2]);
  if (!from && !to) return;
  return {
    key: "shuttleTimetable",
    href: from && to && from !== to ? busJourneyHref(from, to) : "/catalog/bus",
  } as const;
}

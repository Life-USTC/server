import { englishHours } from "./hours-copy";
import { english, t as translate } from "./language";
import { mealsAt } from "./meals";
import { type Exhibit, exhibits, type Notice, notices } from "./notice-data";
import {
  examDay,
  isHoliday,
  isSummer,
  onDay,
  wd,
  withinSnapshot,
} from "./service-calendar";
import schedule, {
  type AvailabilityRow,
  type SourceId,
  type TimePeriod,
} from "./services";
import policy from "./venue-data";
import { calendarPolicy, publishedWindow } from "./venue-model";

export * from "./service-calendar";
export * from "./shuttle-rules";

// One source may affect only a service or part of a building. A timetable never implies physical access.

export { exhibits, notices };
export const showPhase = (e: Exhibit, d: string) =>
  d < e.start
    ? translate("尚未开展", "Upcoming")
    : !e.end
      ? translate("结束日期未公布", "End date unannounced")
      : d > e.end
        ? translate("展期结束", "Exhibition ended")
        : translate("展期内", "Exhibition open");
export function appliesAt(n: Notice, d: string, t: string) {
  if (!n.windows) return onDay(d, t, n.start, n.end);
  const dateTime = `${d}T${t}`;
  return n.windows.some(
    ([from, until]) => dateTime >= from && dateTime < until,
  );
}
export const visibleNotices = (
  d: string,
  t: string,
  id: string | null = null,
) => notices.filter((n) => (!id || n.ids.includes(id)) && appliesAt(n, d, t));
export function openSlot(t: string, spans: readonly TimePeriod[]) {
  return spans.some(([start, end]) => t >= start && t < end);
}
function hours(
  title: string,
  t: string,
  spans: TimePeriod[],
  source: SourceId | null | undefined,
  extra = "",
  opts: { stop?: string } = {},
): AvailabilityRow {
  const at = openSlot(t, spans);
  const early = spans.length && t < spans[0][0];
  const closedForEntry = at && opts.stop && t >= opts.stop;
  const state = closedForEntry
    ? translate("已停止入馆", "Last entry has passed")
    : at
      ? translate("开放时段内", "Within opening hours")
      : early
        ? translate("尚未开放", "Opens later")
        : spans.length
          ? translate("开放时段外", "Outside opening hours")
          : translate("当天不开放", "Closed on this date");
  return {
    title,
    state,
    periods: spans,
    kind: closedForEntry ? "alert" : at ? "ok" : "muted",
    detail: [spans.map((s) => s.join("–")).join(translate("、", ", ")), extra]
      .filter(Boolean)
      .join(" · "),
    source,
  };
}
const info = (
  title: string,
  state: string,
  detail: string,
  source: SourceId,
  kind = "muted",
): AvailabilityRow => ({
  title,
  state,
  detail,
  source,
  kind,
});
type VenueHoursReference = {
  id: string;
  gateReported?: boolean;
  gateSource?: SourceId | null;
  hoursTag?: string;
};
export function availability(
  f: VenueHoursReference,
  d: string,
  t: string,
  room = "",
  floor = "",
): AvailabilityRow[] {
  const rows = venueHours(f, d, t, room, floor);
  return english ? rows.map(englishHours) : rows;
}
function venueHours(
  f: VenueHoursReference,
  d: string,
  t: string,
  room: string,
  floor: string,
): AvailabilityRow[] {
  const id = f.id,
    day = wd(d),
    summer = isSummer(d);
  const dated = calendarPolicy(id, d, t, room, floor);
  if (dated) return [dated];
  const meals = mealsAt(id, d);
  if (meals.length) return meals;
  const closure = visibleNotices(d, t, id).find((n) => n.tag === "交通");
  if (closure)
    return [
      info(
        translate("通行提示", "Access notice"),
        translate("临时管控", "Temporary restrictions"),
        closure.body,
        closure.source,
        "alert",
      ),
    ];
  const span = schedule.table[id]?.find(
    (v) =>
      v.from <= d && d <= v.until && (!v.weekdays || v.weekdays.includes(day)),
  );
  const record = span ? schedule.records[span.ref] : undefined;
  if (Array.isArray(record))
    return record.map((item) => {
      if ("state" in item && !item.periods) return item;
      const periods = item.periods ?? [];
      const active = hours(item.title, t, periods, item.source, "", item);
      if (item.booking)
        active.state = openSlot(t, periods)
          ? translate("预约时段内", "Within booking hours")
          : translate("预约时段外", "Outside booking hours");
      return { ...item, state: active.state, kind: active.kind };
    });

  const window = publishedWindow(
    id,
    d,
    !withinSnapshot(d) || isHoliday(d) || summer,
  );
  if (window) {
    const value =
      window.periods?.map((p) => p.join("–")).join(translate("、", ", ")) ||
      window.state;
    return [
      {
        title: window.label,
        state: window.state || translate("参考时间", "Reference hours"),
        detail: value,
        kind: "muted",
        source: null,
        periods: window.periods,
        confidence: window.confidence,
      },
    ];
  }
  const routine = policy.teachingHours;
  if (
    withinSnapshot(d) &&
    routine?.targets.includes(id) &&
    !summer &&
    !isHoliday(d) &&
    !examDay(d)
  )
    return [
      {
        ...routine,
        kind: "muted",
        state: translate(
          "教学楼作息参考",
          "Teaching building hours for reference",
        ),
      },
    ];
  if (f.gateReported)
    return [
      info(
        translate("通行条件", "Access"),
        translate("待核实", "Unconfirmed"),
        translate(
          "校方资料提到此侧门区，未确认门禁时段、通行方向和具体入口位置。",
          "University sources mention this side gate area. Hours, travel direction and exact entrance are unconfirmed.",
        ),
        f.gateSource || "gateRoad",
      ),
    ];
  if (f.hoursTag) {
    const m = /^(?:(Mo-Su|Sa-Su) )?(\d\d?):(\d\d)\s*-\s*(\d\d?):(\d\d)$/.exec(
      f.hoursTag,
    );
    if (
      m &&
      (m[1] !== "Sa-Su" || [0, 6].includes(day)) &&
      !isHoliday(d) &&
      !summer
    )
      return [
        hours(
          translate("社区记录", "Community report"),
          t,
          [
            [
              m[2].padStart(2, "0") + ":" + m[3],
              m[4].padStart(2, "0") + ":" + m[5],
            ],
          ],
          "osm",
          translate(
            "非校方时间，出发前请确认",
            "Unofficial hours. Check before leaving.",
          ),
        ),
      ];
  }
  return [];
}

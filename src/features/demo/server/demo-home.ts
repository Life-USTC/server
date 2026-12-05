import {
  DEMO_REFERENCE_NOW,
  type DemoIdentity,
} from "@/features/demo/lib/demo-types";
import type {
  AnonymousHomeInformation,
  HomeCampusNow,
} from "@/features/workspace/server/anonymous-home-sections";
import { getAnonymousHomePageCopy } from "@/features/workspace/server/workspace-page-copy";
import type { AppLocale } from "@/i18n/config";
import { shanghaiDayjs } from "@/lib/time/shanghai-dayjs";
import { homeSources } from "../lib/demo-home-sources";
import { getDemoCalendar } from "./demo-calendar";
import { getDemoHomeworksTabData } from "./demo-homeworks";
import { getDemoCatalogLinksData } from "./demo-links";
import { getDemoTodos } from "./demo-todos";
import { getDemoWeatherSnapshot } from "./demo-weather";
import { getDemoView, getDemoWorkspacePage } from "./demo-workspace";

/** Offline snapshot. Dates are publication dates for notices and event dates for activities. */
export function getDemoHomeInformation(
  locale: AppLocale,
): AnonymousHomeInformation {
  const en = locale === "en-us";
  const library = en ? "USTC Library" : "中国科大图书馆";
  return {
    notices: [
      {
        key: "library-hours",
        href: homeSources.library,
        title: en
          ? "Library access during the autumn holidays"
          : "中秋、国庆期间图书馆开放安排",
        meta: library,
        dateLabel: "2026-09-14",
      },
      {
        key: "autumn-holidays",
        href: homeSources.holidays,
        title: en
          ? "Mid-Autumn and National Day holidays"
          : "中秋节、国庆节放假调休安排",
        meta: en ? "USTC" : "中国科学技术大学",
        dateLabel: "2026-09-08",
      },
      {
        key: "information-literacy",
        href: homeSources.literacy,
        title: en
          ? "AI and information literacy competition · Anhui division"
          : "大学生「AI＋信息素养」大赛安徽赛区通知",
        meta: library,
        dateLabel: "2026-09-02",
      },
    ],
    activities: [
      {
        key: "ict-seminar",
        href: homeSources.seminar,
        title: en
          ? "Haiqing Zhou · Fermion–antifermion binding energies"
          : "周海清学术报告：费米子与反费米子的束缚能",
        meta: "16:00 · PCFT C1124",
        dateLabel: "2026-09-24",
        crossDay: false,
      },
      {
        key: "nonlinear-meeting",
        href: homeSources.meeting,
        title: en
          ? "Anhui Nonlinear Science Society annual meeting"
          : "安徽省非线性科学学会年会",
        meta: en
          ? "08:30 · East Campus, Teaching Building 5"
          : "08:30 · 东区第五教学楼",
        dateLabel: "2026-09-27",
        crossDay: false,
      },
    ],
  };
}

export function getDemoHomePage(identity: DemoIdentity, locale: AppLocale) {
  const homeCopy = getAnonymousHomePageCopy(locale);
  return {
    demo: getDemoView(identity, locale),
    homeCopy,
    information: getDemoHomeInformation(locale),
    locale,
    mainContentLabel: homeCopy.homepage.publicWorkspace.title,
  };
}

export function getDemoHomeCampusNow(
  locale: AppLocale,
  section?: "bus" | "weather",
): HomeCampusNow {
  const english = locale === "en-us";
  return {
    weather:
      section === "bus"
        ? null
        : (["ustc-main", "ustc-gaoxin"] as const).map((locationKey) => {
            const snapshot = getDemoWeatherSnapshot(locationKey, locale);
            const today = snapshot.daily[0];
            return {
              locationKey,
              temperature: `${snapshot.current.temperature}°C`,
              condition: snapshot.current.condition.text,
              rangeLabel: `${today.temperatureLow}–${today.temperatureHigh}°C`,
              hourly: snapshot.hourly.slice(0, 3).map((hour) => ({
                key: `${locationKey}-${hour.at}`,
                label: shanghaiDayjs(hour.at).format("HH:mm"),
                temperature: `${hour.temperature}°C`,
              })),
            };
          }),
    bus:
      section === "weather"
        ? null
        : {
            originNote: english
              ? "From Gaoxin Campus · weekday service"
              : "高新园区出发 · 工作日班次",
            emptyNote: english ? "No more departures" : "今日班次已结束",
            departures: ["09:35", "12:50", "14:30", "16:00", "18:30"].map(
              (time) => {
                const [hour, minute] = time.split(":").map(Number);
                const reference = shanghaiDayjs(DEMO_REFERENCE_NOW);
                const minutes =
                  (hour - reference.hour()) * 60 + minute - reference.minute();
                const hours = Math.floor(minutes / 60);
                const rest = minutes % 60;
                const interval = [
                  hours && (english ? hours + " h" : hours + " 小时"),
                  rest && (english ? rest + " min" : rest + " 分钟"),
                ]
                  .filter(Boolean)
                  .join(" ");
                return {
                  key: "gaoxin-" + time,
                  destination: english
                    ? "East Campus via West Campus"
                    : "东区（经西区）",
                  departureTime: time,
                  relativeLabel: english ? "In " + interval : interval + "后",
                };
              },
            ),
          },
  };
}

/** Queries may select fixture weeks, never a different clock or a real owner. */
export function getDemoHomeOverview(
  identity: DemoIdentity,
  locale: AppLocale,
  query = new URLSearchParams(),
) {
  const calendar = getDemoCalendar(identity, locale);
  const snapshotAt = query.get("snapshotAt");
  const overviewWeek = query.get("overviewWeek");
  const firstVisibleDate = calendar.semesterWeeks[0]?.[0];
  const lastVisibleDate = calendar.semesterWeeks.at(-1)?.at(-1);
  if (
    snapshotAt !== null &&
    new Date(snapshotAt).getTime() !== new Date(DEMO_REFERENCE_NOW).getTime()
  )
    return null;
  if (
    overviewWeek !== null &&
    (!/^\d{4}-\d{2}-\d{2}$/.test(overviewWeek) ||
      shanghaiDayjs(overviewWeek).format("YYYY-MM-DD") !== overviewWeek ||
      !firstVisibleDate ||
      !lastVisibleDate ||
      overviewWeek < firstVisibleDate ||
      overviewWeek > lastVisibleDate)
  )
    return null;
  const source = getDemoWorkspacePage(identity, locale, "calendar");
  const pendingHomeworks = getDemoHomeworksTabData(
    locale,
  ).homeworkSummaries.filter(
    (homework) => homework.completionRequired && !homework.completion,
  );
  return {
    ...source,
    tab: "overview" as const,
    overviewWeek,
    mainContentLabel: source.copy.workspace.nav.overview.title,
    todos: getDemoTodos(locale),
    overview: {
      calendar,
      currentTermName: calendar.activeCalendarSemesterName ?? null,
      dueToday: pendingHomeworks.filter(
        (homework) =>
          homework.submissionDueAt &&
          shanghaiDayjs(homework.submissionDueAt).format("YYYY-MM-DD") ===
            calendar.todayDate,
      ),
      hasAnySelection: source.subscribedSectionCount > 0,
      hasCurrentTermSelection: true,
      overviewLinks: getDemoCatalogLinksData(locale).overviewLinks,
      pendingHomeworks,
      todaySessions: calendar.allSessions.filter(
        (session) => session.dateKey === calendar.todayDate,
      ),
    },
  };
}

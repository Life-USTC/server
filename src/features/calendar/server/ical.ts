import { formatDate, ICalCalendar } from "ical-generator";
import type { PublicCalendarSection } from "@/features/calendar/server/calendar-export-data";
import {
  appendSectionEvents,
  type CalendarHomework,
  type CalendarSection,
  type CalendarTodo,
  createHomeworkEvent,
  createTodoEvent,
  ICAL_SITE_URL,
  loadLocationAssets,
} from "@/features/calendar/server/ical-event-builders";
import type { AppLocale } from "@/i18n/config";
import { APP_TIME_ZONE } from "@/lib/time/parse-date-input";
import { shanghaiDayjs } from "@/lib/time/shanghai-dayjs";

function generateShanghaiVTimezone(timezone: string): string | null {
  if (timezone !== APP_TIME_ZONE) return null;
  return [
    "BEGIN:VTIMEZONE",
    `TZID:${APP_TIME_ZONE}`,
    `X-LIC-LOCATION:${APP_TIME_ZONE}`,
    "BEGIN:STANDARD",
    "TZOFFSETFROM:+0800",
    "TZOFFSETTO:+0800",
    "TZNAME:CST",
    "DTSTART:19700101T000000",
    "END:STANDARD",
    "END:VTIMEZONE",
  ].join("\r\n");
}

const SHANGHAI_TZ_CONFIG = {
  name: APP_TIME_ZONE,
  generator: generateShanghaiVTimezone,
};

export class Rfc5545Calendar extends ICalCalendar {
  override toString(): string {
    const events = this.events();
    let eventIndex = 0;

    // ical-generator applies the calendar timezone to DTSTAMP, but RFC 5545
    // requires that property to be serialized as UTC for every VEVENT.
    return super.toString().replace(/^DTSTAMP:[^\r\n]*/gm, (line) => {
      const event = events[eventIndex++];
      return event ? `DTSTAMP:${formatDate(null, event.stamp())}` : line;
    });
  }
}

function createCalendar(name: string, description: string, url: string) {
  return new Rfc5545Calendar({
    name,
    description,
    timezone: SHANGHAI_TZ_CONFIG,
    url,
    scale: "GREGORIAN",
  });
}

async function addSectionEvents(
  calendar: ICalCalendar,
  sections: CalendarSection[],
  locale: AppLocale,
) {
  if (
    !sections.some(
      (section) => section.schedules.length || section.exams.length,
    )
  )
    return;
  const [geoData, roomMaps] = await loadLocationAssets();
  appendSectionEvents(calendar, sections, geoData, roomMaps, locale);
}

async function addPublicSectionEvents(
  calendar: ICalCalendar,
  sections: PublicCalendarSection[],
  locale: AppLocale,
) {
  await addSectionEvents(calendar, sections, locale);
  for (const section of sections) {
    for (const homework of section.homeworks) {
      createHomeworkEvent({ ...homework, section }, calendar, locale);
    }
  }
}

export async function createSectionCalendar(
  section: PublicCalendarSection,
  locale: AppLocale = "zh-cn",
) {
  const calendar = createCalendar(
    `${section.course.nameCn} (${section.code})`,
    `Calendar for ${section.course.nameCn} (${section.code}), brought to you by Life@USTC`,
    `${ICAL_SITE_URL}/catalog/sections/${section.jwId}`,
  );

  await addPublicSectionEvents(calendar, [section], locale);
  return calendar;
}

export async function createMultiSectionCalendar(
  sections: PublicCalendarSection[],
  locale: AppLocale = "zh-cn",
) {
  const calendar = createCalendar(
    "Life @ USTC",
    `Calendar for subscribed courses, brought to you by Life@USTC <${ICAL_SITE_URL}/>`,
    ICAL_SITE_URL,
  );

  await addPublicSectionEvents(calendar, sections, locale);
  return calendar;
}

export async function createUserCalendar({
  sections,
  homeworks,
  todos,
  youngEvents = [],
  locale = "zh-cn",
}: {
  sections: CalendarSection[];
  homeworks: CalendarHomework[];
  todos: CalendarTodo[];
  youngEvents?: Array<{
    youngId: string;
    name: string;
    startAt: Date | null;
    endAt: Date | null;
    location: string | null;
    sourceMissing: boolean;
    lastSeenAt: Date | null;
  }>;
  locale?: AppLocale;
}) {
  const calendar = createCalendar(
    "Life @ USTC",
    `Calendar for the current user, including subscribed courses and personal deadlines, brought to you by Life@USTC <${ICAL_SITE_URL}/>`,
    ICAL_SITE_URL,
  );

  await addSectionEvents(calendar, sections, locale);
  for (const homework of homeworks)
    createHomeworkEvent(homework, calendar, locale);
  for (const todo of todos) createTodoEvent(todo, calendar, locale);
  for (const event of youngEvents) {
    if (!event.startAt) continue;
    calendar.createEvent({
      id: `young-${event.youngId}@life-ustc`,
      // Native Date values use the host's wall clock in ical-generator;
      // pass a timezone-aware value, as the other event builders already do.
      start: shanghaiDayjs(event.startAt),
      timezone: APP_TIME_ZONE,
      ...(event.endAt && event.endAt > event.startAt
        ? { end: shanghaiDayjs(event.endAt) }
        : {}),
      summary: event.name,
      location: event.location ?? undefined,
      url: `${ICAL_SITE_URL}/catalog/young-events/${encodeURIComponent(event.youngId)}`,
      description: event.sourceMissing
        ? "来源暂缺，请核实校方信息 / Source unavailable; verify official details."
        : "订阅活动不等于校方报名 / Subscribing does not register attendance.",
      lastModified: event.lastSeenAt ?? undefined,
    });
  }
  return calendar;
}

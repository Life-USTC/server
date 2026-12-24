import { type ICalCalendar, ICalEventBusyStatus } from "ical-generator";
import { ICAL_SITE_URL } from "@/features/calendar/server/ical-event-constants";
import {
  buildLocationField,
  classroomMapLinks,
  eventTimeRange,
  type GeoData,
  toCategories,
} from "@/features/calendar/server/ical-event-utils";
import { getIcalLabels } from "@/features/calendar/server/ical-labels";
import type { AppLocale } from "@/i18n/config";
import { APP_TIME_ZONE } from "@/lib/time/parse-date-input";
import type { CalendarSection } from "./ical-event-types";

export function createScheduleEvent(
  schedule: CalendarSection["schedules"][number],
  section: CalendarSection,
  calendar: ICalCalendar,
  geoData: GeoData,
  locale: AppLocale,
) {
  if (!schedule.date) return;

  const L = getIcalLabels(locale);
  const { start, end } = eventTimeRange(
    schedule.date,
    schedule.startTime,
    schedule.endTime,
  );

  const location =
    schedule.customPlace ||
    schedule.room?.nameCn ||
    schedule.room?.code ||
    L.locationTbd;

  const teacherNames =
    schedule.teacherParticipations?.length > 0
      ? schedule.teacherParticipations
          .map(({ teacher: t }) =>
            [t.nameCn, t.nameEn].filter(Boolean).join(" / "),
          )
          .join(", ")
      : "";

  const description = [
    section.course.nameCn,
    ...classroomMapLinks(
      [schedule.customPlace || schedule.room?.code],
      L.roomMapPrefix,
    ),
    teacherNames && `${L.teacherPrefix}${teacherNames}`,
    schedule.experiment && `${L.experimentPrefix}${schedule.experiment}`,
  ]
    .filter(Boolean)
    .join("\n");

  calendar.createEvent({
    start,
    end,
    timezone: APP_TIME_ZONE,
    summary: section.course.nameCn,
    description,
    location: buildLocationField(location, geoData),
    id: `${ICAL_SITE_URL}/schedule/${schedule.id}`,
    sequence: 0,
    busystatus: ICalEventBusyStatus.BUSY,
    categories: toCategories([
      L.courseCategory,
      section.course.nameCn,
      section.code,
      section.course.code,
    ]),
  });
}

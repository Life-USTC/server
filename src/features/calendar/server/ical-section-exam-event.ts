import {
  type ICalCalendar,
  ICalEventBusyStatus,
  ICalEventTransparency,
} from "ical-generator";
import { ICAL_SITE_URL } from "@/features/calendar/server/ical-event-constants";
import {
  buildLocationField,
  eventTimeRange,
  type GeoData,
  type RoomMaps,
  toCategories,
} from "@/features/calendar/server/ical-event-utils";
import {
  examTypeLabel,
  getIcalLabels,
} from "@/features/calendar/server/ical-labels";
import { roomCodeSchema } from "@/features/rooms/server/room-map-schema";
import { lookupRoomMap } from "@/features/rooms/server/room-map-service";
import type { AppLocale } from "@/i18n/config";
import { APP_TIME_ZONE } from "@/lib/time/parse-date-input";
import { shanghaiDayjs } from "@/lib/time/shanghai-dayjs";
import type { CalendarSection } from "./ical-event-types";

export function createExamEvent(
  exam: CalendarSection["exams"][number],
  section: CalendarSection,
  calendar: ICalCalendar,
  geoData: GeoData,
  roomMaps: RoomMaps,
  locale: AppLocale,
) {
  if (!exam.examDate) return;

  const L = getIcalLabels(locale);
  const { startTime, endTime } = exam;
  const allDay = startTime === null;
  const timing = allDay
    ? { start: shanghaiDayjs(exam.examDate).startOf("day"), end: null }
    : eventTimeRange(exam.examDate, startTime, endTime ?? startTime);

  const rooms = exam.examRooms
    .map((r) => r.room)
    .filter(Boolean)
    .join(", ");
  const location = rooms || L.examLocationTbd;
  const typeLabel = examTypeLabel(exam.examType, locale);

  const maps = exam.examRooms.flatMap(({ room }) => {
    const code = roomCodeSchema.safeParse(room);
    if (!code.success) return [];
    const map = lookupRoomMap(room, roomMaps);
    return map.imageUrl ? [map] : [];
  });
  const imageUrls = [
    ...new Set(maps.flatMap((map) => (map.imageUrl ? [map.imageUrl] : []))),
  ];

  const description = [
    `${section.course.nameCn} (${section.code})`,
    `${L.examTypePrefix}${typeLabel}`,
    allDay && L.examTimeTbd,
    exam.examMode && `${L.examModePrefix}${exam.examMode}`,
    exam.examTakeCount && `${L.examTakeCountPrefix}${exam.examTakeCount}`,
    rooms && `${L.examRoomPrefix}${rooms}`,
    ...maps.map((map) => `${L.roomMapPrefix}${map.code}: ${map.imageUrl}`),
  ]
    .filter(Boolean)
    .join("\n");

  calendar.createEvent({
    ...timing,
    allDay,
    end: endTime === null ? null : timing.end,
    timezone: APP_TIME_ZONE,
    summary: `${section.course.nameCn} - ${typeLabel}`,
    description,
    location: buildLocationField(location, geoData),
    id: `${ICAL_SITE_URL}/exam/${exam.id}`,
    sequence: 0,
    busystatus: allDay ? ICalEventBusyStatus.FREE : ICalEventBusyStatus.BUSY,
    transparency: allDay ? ICalEventTransparency.TRANSPARENT : null,
    categories: toCategories([
      L.examCategory,
      typeLabel,
      section.course.nameCn,
      section.code,
      section.course.code,
    ]),
    attachments: imageUrls,
  });
}

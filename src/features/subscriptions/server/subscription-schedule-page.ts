import type { scheduleTeacherContextSelect } from "@/features/catalog/server/academic-query-includes";
import {
  buildScheduleEntryDto,
  toScheduleRoomDto,
} from "@/features/catalog/server/schedule-read-model";
import { Prisma } from "@/generated/prisma/client";
import { type AppLocale, DEFAULT_LOCALE } from "@/i18n/config";
import { subscribedScheduleEntrySchema } from "@/lib/api/schemas/schedule-response-schema-core";
import { countedPageSql, type PageRow, type RowRange } from "@/lib/db/sql-page";
import { toLocalizedNameDto } from "@/lib/localized-name";
import { buildPaginatedResponse, normalizePagination } from "@/lib/pagination";
import { formatShanghaiDate } from "@/lib/time/shanghai-format";
import {
  type AcademicScope,
  type AcademicSection,
  activeSectionsSql,
  type CalendarWindow,
  calendarLocale,
  readAcademicRows,
  sectionDetailsSql,
} from "./subscription-academic-scope";
import {
  type RawSection,
  restoreSection,
} from "./subscription-section-display";

type Meeting = Prisma.ScheduleGetPayload<{
  include: {
    room: {
      include: {
        building: { include: { campus: true } };
        roomType: true;
      };
    };
    teacherParticipations: {
      select: {
        periods: true;
        exerciseClass: true;
        teacher: { select: typeof scheduleTeacherContextSelect };
      };
    };
    scheduleGroup: true;
  };
}>;
type SubscribedScheduleRecord = Meeting & {
  section: ReturnType<typeof restoreSection<RawSection>>;
};
type Filters = {
  locale?: AppLocale;
  dateFrom?: Date;
  dateTo?: Date;
  weekday?: number;
  startMinuteFrom?: number;
  startMinuteTo?: number;
  semesterId?: number;
};

export function buildSubscribedScheduleEntryDto(
  input: SubscribedScheduleRecord,
  locale: AppLocale,
) {
  const schedule = buildScheduleEntryDto(input, locale);
  const teachers = schedule.teachers.map((teacher, index) => {
    const source = input.teacherParticipations[index].teacher;
    return {
      ...teacher,
      teacherTitle: source.teacherTitle
        ? {
            id: source.teacherTitle.id,
            jwId: source.teacherTitle.jwId,
            code: source.teacherTitle.code,
            enabled: source.teacherTitle.enabled,
            ...toLocalizedNameDto(source.teacherTitle, locale),
          }
        : null,
      _count: { sections: source._count.sections },
    };
  });
  return {
    ...schedule,
    teachers,
    teacherParticipations: schedule.teacherParticipations.map(
      (participation, index) => ({
        ...participation,
        teacher: teachers[index],
      }),
    ),
  };
}

export function toSubscribedScheduleEntryDto(
  input: SubscribedScheduleRecord,
  locale: AppLocale,
) {
  return subscribedScheduleEntrySchema.parse(
    buildSubscribedScheduleEntryDto(input, locale),
  );
}

function minuteToScheduleTime(minute: number) {
  return Math.floor(minute / 60) * 100 + (minute % 60);
}

async function readSchedules<S extends AcademicScope>(
  scope: S,
  {
    locale = DEFAULT_LOCALE,
    dateFrom,
    dateTo,
    weekday,
    startMinuteFrom,
    startMinuteTo,
    semesterId,
  }: Filters,
  range: RowRange,
) {
  const predicates = [
    Prisma.sql`m."sectionId" IN (${activeSectionsSql(scope, semesterId)})`,
  ];
  if (dateFrom)
    predicates.push(
      Prisma.sql`m.date >= ${formatShanghaiDate(dateFrom)}::date`,
    );
  if (dateTo)
    predicates.push(Prisma.sql`m.date <= ${formatShanghaiDate(dateTo)}::date`);
  if (weekday) predicates.push(Prisma.sql`m.weekday = ${weekday}`);
  if (startMinuteFrom !== undefined)
    predicates.push(
      Prisma.sql`m."startTime" >= ${minuteToScheduleTime(startMinuteFrom)}`,
    );
  if (startMinuteTo !== undefined)
    predicates.push(
      Prisma.sql`m."startTime" <= ${minuteToScheduleTime(startMinuteTo)}`,
    );

  const eligible = Prisma.sql`SELECT m.id, m."sectionId", m.date, m."startTime" FROM "Schedule" m WHERE ${Prisma.join(predicates, " AND ")}`;
  const orderBy = Prisma.sql`p.date, p."startTime", p.id`;
  const selected = countedPageSql(eligible, orderBy, range);

  // Resolve teachers and their active section counts once per selected teacher.
  const rows = await readAcademicRows<
    PageRow<Meeting & { section: AcademicSection<S> }>
  >(
    scope,
    Prisma.sql`
    ${selected},
    sections AS MATERIALIZED (${sectionDetailsSql(scope)}),
    teacher_ids AS (
      SELECT DISTINCT part."B" AS id
      FROM page_rows m JOIN "_ScheduleTeachers" part ON part."A" = m.id
    ),
    teacher_context AS MATERIALIZED (
      SELECT t.id, jsonb_build_object(
        'id', t.id, 'jwId', t."jwId", 'personId', t."personId", 'code', t.code,
        'nameCn', t."nameCn", 'nameEn', t."nameEn",
        'department', CASE WHEN d.id IS NOT NULL THEN jsonb_build_object(
          'id', d.id, 'code', d.code, 'isCollege', d."isCollege",
          'nameCn', d."nameCn", 'nameEn', d."nameEn") END,
        'teacherTitle', to_jsonb(title),
        '_count', jsonb_build_object('sections', (
          SELECT count(*) FROM "_SectionTeachers" st
          JOIN "Section" active ON active.id = st."A" AND active."retiredAt" IS NULL
          WHERE st."B" = t.id
        ))
      ) AS teacher
      FROM teacher_ids ids
      JOIN "Teacher" t ON t.id = ids.id
      LEFT JOIN "Department" d ON d.id = t."departmentId"
      LEFT JOIN "TeacherTitle" title ON title.id = t."teacherTitleId"
    )
    SELECT page_total.total, m.*,
      CASE WHEN room.id IS NOT NULL THEN to_jsonb(room) || jsonb_build_object(
        'building', CASE WHEN building.id IS NOT NULL THEN to_jsonb(building) ||
          jsonb_build_object('campus', to_jsonb(campus)) END,
        'roomType', to_jsonb(room_type)) END AS room,
      s.section,
      to_jsonb(sg) AS "scheduleGroup",
      COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
          'periods', part.periods, 'exerciseClass', part."exerciseClass", 'teacher', ctx.teacher
        ) ORDER BY ctx.id)
        FROM "_ScheduleTeachers" part JOIN teacher_context ctx ON ctx.id = part."B"
        WHERE part."A" = p.id
      ), '[]'::jsonb) AS "teacherParticipations"
    FROM page_total
    LEFT JOIN page_rows p ON true
    LEFT JOIN "Schedule" m ON m.id=p.id
    LEFT JOIN sections s ON s.id=p."sectionId"
    LEFT JOIN "ScheduleGroup" sg ON sg.id=m."scheduleGroupId"
    LEFT JOIN "Room" room ON room.id=m."roomId"
    LEFT JOIN "RoomType" room_type ON room_type.id=room."roomTypeId"
    LEFT JOIN "Building" building ON building.id=room."buildingId"
    LEFT JOIN "Campus" campus ON campus.id=building."campusId"
    ORDER BY ${orderBy}
  `,
  );
  const data = rows.flatMap((row) => {
    if (row.id === null) return [];
    const { total: _, section, ...meeting } = row;
    return [{ ...meeting, section: restoreSection(section, locale) }];
  });
  return { data, total: Number(rows[0].total) };
}

export async function listCalendarSchedules({
  userId,
  sectionIds,
  sectionContext,
  dateFrom,
  dateTo,
  locale,
}: CalendarWindow) {
  if (!sectionIds.length) return [];
  const language = calendarLocale(locale);
  const { data } = await readSchedules(
    { userId, sectionIds, sectionContext },
    {
      dateFrom,
      dateTo,
      locale: language,
    },
    "window",
  );
  return data.map(({ room, ...meeting }) => ({
    ...meeting,
    room: room && toScheduleRoomDto(room, language),
  }));
}

export async function listSubscribedSchedules(
  userId: string,
  options: Filters & { limit: number },
) {
  return (await readSchedules({ userId }, options, { limit: options.limit }))
    .data;
}

export async function listSubscribedSchedulePage(
  userId: string,
  options: Filters & { pagination: { page: number; pageSize: number } },
) {
  const page = normalizePagination(options.pagination);
  const { data, total } = await readSchedules({ userId }, options, page);
  return buildPaginatedResponse(data, page.page, page.pageSize, total);
}

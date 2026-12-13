import type { AppLocale } from "@/i18n/config";
import { type CampusName, toLocalizedCampusName } from "@/lib/academic-campus";
import { toLocalizedNameDto } from "@/lib/localized-name";

type Label = { nameCn: string; nameEn: string | null };

type ScheduleRow = {
  id: number;
  date: string | null;
  weekday: number;
  startTime: number;
  endTime: number;
  weekIndex: number;
  startUnit: number;
  endUnit: number;
  lessonType: string | null;
  customPlace: string | null;
  room:
    | (Label & {
        code: string;
        building: (Label & { campus: CampusName | null }) | null;
      })
    | null;
};

export type SectionPageScheduleRows = {
  schedules: ScheduleRow[];
  instructors: (Label & {
    scheduleId: number;
    teacherId: number;
    periods: number | null;
    exerciseClass: boolean | null;
  })[];
};

export const SECTION_PAGE_SCHEDULES_SQL = `
  WITH schedules AS MATERIALIZED (
    SELECT m.id, m.date, m.weekday, m."startTime", m."endTime", m."weekIndex",
      m."startUnit", m."endUnit", m."lessonType", m."customPlace",
      CASE WHEN r.id IS NOT NULL THEN json_build_object(
        'code', r.code, 'nameCn', r."nameCn", 'nameEn', r."nameEn",
        'building', CASE WHEN b.id IS NOT NULL THEN json_build_object(
          'nameCn', b."nameCn", 'nameEn', b."nameEn",
          'campus', CASE WHEN c.id IS NOT NULL THEN json_build_object(
            'jwId', c."jwId", 'nameCn', c."nameCn", 'nameEn', c."nameEn"
          ) END
        ) END
      ) END AS room
    FROM "Schedule" m
    LEFT JOIN "Room" r ON r.id = m."roomId"
    LEFT JOIN "Building" b ON b.id = r."buildingId"
    LEFT JOIN "Campus" c ON c.id = b."campusId"
    WHERE m."sectionId" = s.id
    ORDER BY m.date, m.weekday, m."startTime"
  ),
  schedule_participations AS MATERIALIZED (
    SELECT "A", "B", periods, "exerciseClass", row_number() OVER () AS position
    FROM "_ScheduleTeachers"
    WHERE "A" = ANY(ARRAY(SELECT id FROM schedules))
  )
  SELECT json_build_object(
    'schedules', COALESCE((SELECT json_agg(row_to_json(m)) FROM schedules m), '[]'::json),
    'instructors', COALESCE((
      SELECT json_agg(json_build_object(
        'scheduleId', p."A", 'teacherId', p."B", 'nameCn', t."nameCn", 'nameEn', t."nameEn",
        'periods', p.periods, 'exerciseClass', p."exerciseClass"
      ) ORDER BY p.position)
      FROM schedule_participations p
      JOIN "Teacher" t ON t.id = p."B"
    ), '[]'::json)
  )
`;

export function toSectionPageSchedules(
  { schedules, instructors }: SectionPageScheduleRows,
  locale: AppLocale,
) {
  type Participation = {
    periods: number | null;
    exerciseClass: boolean | null;
    teacher: { id: number } & ReturnType<typeof toLocalizedNameDto>;
  };
  const teachersBySchedule = new Map<number, Participation[]>();
  for (const {
    scheduleId,
    teacherId,
    nameCn,
    nameEn,
    periods,
    exerciseClass,
  } of instructors) {
    const participation = {
      periods,
      exerciseClass,
      teacher: {
        id: teacherId,
        ...toLocalizedNameDto({ nameCn, nameEn }, locale),
      },
    };
    const group = teachersBySchedule.get(scheduleId);
    if (group) group.push(participation);
    else teachersBySchedule.set(scheduleId, [participation]);
  }

  return schedules.map(({ room, ...schedule }) => ({
    ...schedule,
    date: schedule.date ? new Date(schedule.date) : null,
    room: room && {
      code: room.code,
      ...toLocalizedNameDto(room, locale),
      building: room.building && {
        ...toLocalizedNameDto(room.building, locale),
        campus:
          room.building.campus &&
          toLocalizedCampusName(room.building.campus, locale),
      },
    },
    teacherParticipations: teachersBySchedule.get(schedule.id) ?? [],
  }));
}

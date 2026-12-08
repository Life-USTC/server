import { Prisma } from "@/generated/prisma/client";
import type { AppLocale } from "@/i18n/config";
import type { getPrisma } from "@/lib/db/prisma";
import { toLocalizedNameDto } from "@/lib/localized-name";

type Label = { nameCn: string; nameEn: string | null };

type ScheduleRow = {
  id: number;
  date: Date | null;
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
        building: (Label & { campus: Label | null }) | null;
      })
    | null;
};

export async function loadSectionPageSchedules(
  db: ReturnType<typeof getPrisma>,
  jwId: number,
  locale: AppLocale,
) {
  const schedules = await db.$queryRaw<ScheduleRow[]>`
    SELECT m.id, m.date, m.weekday, m."startTime", m."endTime", m."weekIndex",
      m."startUnit", m."endUnit", m."lessonType", m."customPlace",
      CASE WHEN r.id IS NOT NULL THEN json_build_object(
        'code', r.code, 'nameCn', r."nameCn", 'nameEn', r."nameEn",
        'building', CASE WHEN b.id IS NOT NULL THEN json_build_object(
          'nameCn', b."nameCn", 'nameEn', b."nameEn",
          'campus', CASE WHEN c.id IS NOT NULL THEN json_build_object(
            'nameCn', c."nameCn", 'nameEn', c."nameEn"
          ) END
        ) END
      ) END AS room
    FROM "Section" s
    JOIN "Schedule" m ON m."sectionId" = s.id
    LEFT JOIN "Room" r ON r.id = m."roomId"
    LEFT JOIN "Building" b ON b.id = r."buildingId"
    LEFT JOIN "Campus" c ON c.id = b."campusId"
    WHERE s."jwId" = ${jwId}
    ORDER BY m.date, m.weekday, m."startTime"
  `;

  if (schedules.length === 0) return [];

  const matched = await db.$queryRaw<
    (Label & {
      scheduleId: number;
      teacherId: number;
      periods: number | null;
      exerciseClass: boolean | null;
    })[]
  >`
    WITH schedule_participations AS MATERIALIZED (
      SELECT "A", "B", periods, "exerciseClass", row_number() OVER () AS position
      FROM "_ScheduleTeachers"
      WHERE "A" IN (${Prisma.join(schedules.map(({ id }) => id))})
    )
    SELECT p."A" AS "scheduleId", p."B" AS "teacherId",
           t."nameCn", t."nameEn", p.periods, p."exerciseClass"
    FROM schedule_participations p
    JOIN "Teacher" t ON t.id = p."B"
    ORDER BY p.position
  `;
  const participations = matched.map(
    ({ teacherId, nameCn, nameEn, ...record }) => ({
      ...record,
      teacher: {
        id: teacherId,
        ...toLocalizedNameDto({ nameCn, nameEn }, locale),
      },
    }),
  );
  type Participation = Omit<(typeof participations)[number], "scheduleId">;
  const teachersBySchedule = new Map<number, Participation[]>();
  for (const { scheduleId, ...participation } of participations) {
    const group = teachersBySchedule.get(scheduleId);
    if (group) group.push(participation);
    else teachersBySchedule.set(scheduleId, [participation]);
  }

  return schedules.map(({ room, ...schedule }) => ({
    ...schedule,
    room: room && {
      code: room.code,
      ...toLocalizedNameDto(room, locale),
      building: room.building && {
        ...toLocalizedNameDto(room.building, locale),
        campus:
          room.building.campus &&
          toLocalizedNameDto(room.building.campus, locale),
      },
    },
    teacherParticipations: teachersBySchedule.get(schedule.id) ?? [],
  }));
}

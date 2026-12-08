import type { Prisma } from "@/generated/prisma/client";
import type { AppLocale } from "@/i18n/config";
import type { RuntimeDatabaseAdapter } from "@/lib/db/prisma-adapter";
import { toLocalizedNameDto } from "@/lib/localized-name";
import { querySectionPageRows } from "./section-page-query";
import {
  SECTION_RELATED_PREVIEW_LIMIT,
  type sectionPageSelect,
} from "./section-page-select";

type Name = { nameCn: string; nameEn: string | null };
type CoreRow = Omit<
  Prisma.SectionGetPayload<{ select: typeof sectionPageSelect }>,
  | "course"
  | "semester"
  | "campus"
  | "openDepartment"
  | "examMode"
  | "teachLanguage"
  | "roomType"
  | "teachers"
  | "adminClasses"
  | "exams"
  | "teacherAssignments"
> & {
  officialProfile: Prisma.JsonValue;
  course: Name & { id: number; jwId: number };
  relatedCount: number;
  semesterName: string | null;
  semesterStart: string | null;
  semesterEnd: string | null;
  teachers: (Name & {
    id: number;
    teacherTitle: Name | null;
    department: Name | null;
  })[];
  adminClasses: (Name & { id: number; code: string | null })[];
  teacherAssignments: {
    role: string | null;
    teacherLessonType: Name | null;
  }[];
};

export async function loadSectionPageCoreRecord(
  db: RuntimeDatabaseAdapter,
  jwId: number,
  locale: AppLocale,
) {
  // Aggregate collections independently so an instructor never multiplies classes or assignments.
  const [row] = await querySectionPageRows<CoreRow>(
    db,
    `
    SELECT s.id, s."jwId", s.code, s.credits, s.period,
      s."actualPeriods", s."theoryPeriods", s."practicePeriods",
      s."experimentPeriods", s."machinePeriods", s."designPeriods", s."testPeriods",
      s."graduateAndPostgraduate", s."timesPerWeek", s."periodsPerWeek",
      s."stdCount", s."limitCount", s."scheduleRemark", s.remark,
      s."courseId", s."semesterId", s."officialProfile",
      json_build_object('id', c.id, 'jwId', c."jwId", 'nameCn', c."nameCn", 'nameEn', c."nameEn") AS course,
      (SELECT count(*)::int FROM "Section" related
       WHERE related."courseId" = s."courseId" AND related."jwId" <> s."jwId"
         AND related."retiredAt" IS NULL) AS "relatedCount",
      term."nameCn" AS "semesterName", term."startDate" AS "semesterStart", term."endDate" AS "semesterEnd",
      COALESCE((
        WITH instructors AS MATERIALIZED (
          SELECT t.id, t."nameCn", t."nameEn", t."teacherTitleId", t."departmentId",
                 row_number() OVER () AS position
          FROM "Teacher" t JOIN "_SectionTeachers" membership ON membership."B" = t.id
          WHERE membership."A" = s.id
        )
        SELECT json_agg(json_build_object(
          'id', t.id, 'nameCn', t."nameCn", 'nameEn', t."nameEn",
          'teacherTitle', CASE WHEN title.id IS NOT NULL THEN json_build_object('nameCn', title."nameCn", 'nameEn', title."nameEn") END,
          'department', CASE WHEN d.id IS NOT NULL THEN json_build_object('nameCn', d."nameCn", 'nameEn', d."nameEn") END
        ) ORDER BY t.position)
        FROM instructors t
        LEFT JOIN "TeacherTitle" title ON title.id = t."teacherTitleId"
        LEFT JOIN "Department" d ON d.id = t."departmentId"
      ), '[]'::json) AS teachers,
      COALESCE((
        SELECT json_agg(json_build_object(
          'id', a.id, 'code', a.code, 'nameCn', a."nameCn", 'nameEn', a."nameEn"
        ))
        FROM "AdminClass" a JOIN "_SectionAdminClasses" membership ON membership."A" = a.id
        WHERE membership."B" = s.id
      ), '[]'::json) AS "adminClasses",
      COALESCE((
        WITH assignments AS MATERIALIZED (
          SELECT role, "teacherLessonTypeId", row_number() OVER () AS position
          FROM "TeacherAssignment" WHERE "sectionId" = s.id
        )
        SELECT json_agg(json_build_object(
          'role', assignments.role,
          'teacherLessonType', CASE WHEN lesson.id IS NOT NULL THEN json_build_object('nameCn', lesson."nameCn", 'nameEn', lesson."nameEn") END
        ) ORDER BY assignments.position)
        FROM assignments LEFT JOIN "TeacherLessonType" lesson ON lesson.id = assignments."teacherLessonTypeId"
      ), '[]'::json) AS "teacherAssignments"
    FROM "Section" s
    JOIN "Course" c ON c.id = s."courseId"
    LEFT JOIN "Semester" term ON term.id = s."semesterId"
    WHERE s."jwId" = $1
  `,
    [jwId],
  );
  if (!row) return null;

  const {
    course,
    relatedCount,
    semesterName,
    semesterStart,
    semesterEnd,
    teachers,
    adminClasses,
    ...section
  } = row;
  const localized = (name: Name | null) =>
    name && toLocalizedNameDto(name, locale);
  return {
    ...section,
    course: {
      id: course.id,
      jwId: course.jwId,
      ...toLocalizedNameDto(course, locale),
      _count: { sections: relatedCount },
    },
    semester:
      semesterName === null
        ? null
        : {
            nameCn: semesterName,
            startDate: semesterStart ? new Date(semesterStart) : null,
            endDate: semesterEnd ? new Date(semesterEnd) : null,
          },
    teachers: teachers.map(({ id, teacherTitle, department, ...name }) => ({
      id,
      ...toLocalizedNameDto(name, locale),
      teacherTitle: localized(teacherTitle),
      department: localized(department),
    })),
    adminClasses: adminClasses.map(({ id, code, ...name }) => ({
      id,
      code,
      ...toLocalizedNameDto(name, locale),
    })),
  };
}

export async function loadRelatedSectionPreview(
  db: RuntimeDatabaseAdapter,
  jwId: number,
  locale: AppLocale,
) {
  const sections = await querySectionPageRows<{
    id: number;
    jwId: number;
    code: string;
    semester: { nameCn: string } | null;
  }>(
    db,
    `
    SELECT related.id, related."jwId", related.code,
      CASE WHEN term.id IS NOT NULL THEN json_build_object('nameCn', term."nameCn") END AS semester
    FROM "Section" target
    JOIN "Section" related ON related."courseId" = target."courseId"
    LEFT JOIN "Semester" term ON term.id = related."semesterId"
    WHERE target."jwId" = $1 AND related."jwId" <> $1 AND related."retiredAt" IS NULL
    ORDER BY term."jwId" DESC, related.code, related."jwId"
    LIMIT $2
  `,
    [jwId, SECTION_RELATED_PREVIEW_LIMIT],
  );
  if (!sections.length) return [];

  const teachers = await querySectionPageRows<
    Name & { id: number; sectionId: number }
  >(
    db,
    `
    SELECT t.id, t."nameCn", t."nameEn", membership."A" AS "sectionId"
    FROM "Teacher" t JOIN "_SectionTeachers" membership ON membership."B" = t.id
    WHERE membership."A" = ANY($1::int[])
  `,
    [sections.map(({ id }) => id)],
  );
  type Instructor = ReturnType<typeof toLocalizedNameDto> & { id: number };
  const instructorsBySection = new Map<number, Instructor[]>();
  for (const { id, sectionId, ...name } of teachers) {
    const instructor = { id, ...toLocalizedNameDto(name, locale) };
    const instructors = instructorsBySection.get(sectionId);
    if (instructors) instructors.push(instructor);
    else instructorsBySection.set(sectionId, [instructor]);
  }

  return sections.map(({ id, ...section }) => ({
    ...section,
    teachers: instructorsBySection.get(id) ?? [],
  }));
}

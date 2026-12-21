import type { Prisma } from "@/generated/prisma/client";
import type { AppLocale } from "@/i18n/config";
import { type CampusName, toLocalizedCampusName } from "@/lib/academic-campus";
import { toLocalizedNameDto } from "@/lib/localized-name";
import {
  SECTION_PAGE_EXAMS_SQL,
  type SectionPageExamRow,
  toSectionPageExams,
} from "./section-page-exams";
import { querySectionPageRow } from "./section-page-query";
import {
  SECTION_PAGE_SCHEDULES_SQL,
  type SectionPageScheduleRows,
  toSectionPageSchedules,
} from "./section-page-schedules";
import {
  SECTION_RELATED_PREVIEW_LIMIT,
  type sectionPageSelect,
} from "./section-page-select";

type Name = { nameCn: string; nameEn: string | null };
type RelatedSectionRows = {
  sections: {
    id: number;
    jwId: number;
    code: string;
    semester: { nameCn: string } | null;
  }[];
  instructors: (Name & { id: number; sectionId: number })[];
};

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
  campus: CampusName | null;
  examMode: Name | null;
  openDepartment: Name | null;
  roomType: Name | null;
  teachLanguage: Name | null;
  exams: SectionPageExamRow[];
  relatedPreview: RelatedSectionRows;
  scheduleRows: SectionPageScheduleRows;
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

const RELATED_SECTION_ORDER = `
  "sameSemester" DESC NULLS LAST, "semesterStart" DESC NULLS LAST,
  "semesterJwId" DESC NULLS LAST, offering.code, offering."jwId"
`;

const RELATED_SECTION_PREVIEW_SQL = `
  WITH related AS MATERIALIZED (
    SELECT offering.id, offering."jwId", offering.code,
      offering."semesterId" = s."semesterId" AS "sameSemester",
      term."startDate" AS "semesterStart", term."jwId" AS "semesterJwId",
      term."nameCn" AS "semesterName"
    FROM "Section" offering
    LEFT JOIN "Semester" term ON term.id = offering."semesterId"
    WHERE offering."courseId" = s."courseId"
      AND offering."jwId" <> s."jwId" AND offering."retiredAt" IS NULL
    ORDER BY ${RELATED_SECTION_ORDER}
    LIMIT $2
  )
  SELECT json_build_object(
    'sections', COALESCE((
      SELECT json_agg(json_build_object(
        'id', offering.id, 'jwId', offering."jwId", 'code', offering.code,
        'semester', CASE WHEN offering."semesterName" IS NOT NULL THEN
          json_build_object('nameCn', offering."semesterName")
        END
      ) ORDER BY ${RELATED_SECTION_ORDER})
      FROM related offering
    ), '[]'::json),
    'instructors', COALESCE((
      SELECT json_agg(json_build_object(
        'id', t.id, 'nameCn', t."nameCn", 'nameEn', t."nameEn", 'sectionId', membership."A"
      ) ORDER BY membership."A", membership."B")
      FROM "Teacher" t JOIN "_SectionTeachers" membership ON membership."B" = t.id
      WHERE membership."A" = ANY(ARRAY(SELECT id FROM related))
    ), '[]'::json)
  )
`;

// Each collection is correlated with the same section (s). Aggregate them
// separately so instructors never multiply classes or assignments.
const SECTION_TEACHERS_SQL = `
  COALESCE((
    WITH instructors AS MATERIALIZED (
      SELECT t.id, t."nameCn", t."nameEn", t."teacherTitleId", t."departmentId",
             row_number() OVER () AS position
      FROM "Teacher" t JOIN "_SectionTeachers" membership ON membership."B" = t.id
      WHERE membership."A" = s.id
    )
    SELECT json_agg(json_build_object(
      'id', t.id, 'nameCn', t."nameCn", 'nameEn', t."nameEn",
      'teacherTitle', CASE WHEN title.id IS NOT NULL THEN
        json_build_object('nameCn', title."nameCn", 'nameEn', title."nameEn")
      END,
      'department', CASE WHEN d.id IS NOT NULL THEN
        json_build_object('nameCn', d."nameCn", 'nameEn', d."nameEn")
      END
    ) ORDER BY t.position)
    FROM instructors t
    LEFT JOIN "TeacherTitle" title ON title.id = t."teacherTitleId"
    LEFT JOIN "Department" d ON d.id = t."departmentId"
  ), '[]'::json)
`;

const SECTION_CLASSES_SQL = `
  COALESCE((
    SELECT json_agg(json_build_object(
      'id', a.id, 'code', a.code, 'nameCn', a."nameCn", 'nameEn', a."nameEn"
    ))
    FROM "AdminClass" a JOIN "_SectionAdminClasses" membership ON membership."A" = a.id
    WHERE membership."B" = s.id
  ), '[]'::json)
`;

const SECTION_ASSIGNMENTS_SQL = `
  COALESCE((
    WITH assignments AS MATERIALIZED (
      SELECT role, "teacherLessonTypeId", row_number() OVER () AS position
      FROM "TeacherAssignment" WHERE "sectionId" = s.id
    )
    SELECT json_agg(json_build_object(
      'role', assignments.role,
      'teacherLessonType', CASE WHEN lesson.id IS NOT NULL THEN
        json_build_object('nameCn', lesson."nameCn", 'nameEn', lesson."nameEn")
      END
    ) ORDER BY assignments.position)
    FROM assignments LEFT JOIN "TeacherLessonType" lesson ON lesson.id = assignments."teacherLessonTypeId"
  ), '[]'::json)
`;

export async function loadSectionPageCoreRecord(
  jwId: number,
  locale: AppLocale,
) {
  const record = await querySectionPageRow(
    "catalog.section_core",
    `SELECT row_to_json(projected)
     FROM (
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
         ${SECTION_TEACHERS_SQL} AS teachers,
         ${SECTION_CLASSES_SQL} AS "adminClasses",
         ${SECTION_ASSIGNMENTS_SQL} AS "teacherAssignments",
         CASE WHEN campus.id IS NOT NULL THEN
           json_build_object('jwId', campus."jwId", 'nameCn', campus."nameCn", 'nameEn', campus."nameEn")
         END AS campus,
         CASE WHEN roomType.id IS NOT NULL THEN
           json_build_object('nameCn', roomType."nameCn", 'nameEn', roomType."nameEn")
         END AS "roomType",
         CASE WHEN teachLanguage.id IS NOT NULL THEN
           json_build_object('nameCn', teachLanguage."nameCn", 'nameEn', teachLanguage."nameEn")
         END AS "teachLanguage",
         CASE WHEN examMode.id IS NOT NULL THEN
           json_build_object('nameCn', examMode."nameCn", 'nameEn', examMode."nameEn")
         END AS "examMode",
         CASE WHEN openDepartment.id IS NOT NULL THEN
           json_build_object('nameCn', openDepartment."nameCn", 'nameEn', openDepartment."nameEn")
         END AS "openDepartment",
         (${SECTION_PAGE_EXAMS_SQL}) AS exams,
         (${RELATED_SECTION_PREVIEW_SQL}) AS "relatedPreview",
         (${SECTION_PAGE_SCHEDULES_SQL}) AS "scheduleRows"
       FROM "Section" s
       JOIN "Course" c ON c.id = s."courseId"
       LEFT JOIN "Semester" term ON term.id = s."semesterId"
       LEFT JOIN "Campus" campus ON campus.id = s."campusId"
       LEFT JOIN "RoomType" roomType ON roomType.id = s."roomTypeId"
       LEFT JOIN "TeachLanguage" teachLanguage ON teachLanguage.id = s."teachLanguageId"
       LEFT JOIN "ExamMode" examMode ON examMode.id = s."examModeId"
       LEFT JOIN "Department" openDepartment ON openDepartment.id = s."openDepartmentId"
       WHERE s."jwId" = $1
     ) projected`,
    [jwId, SECTION_RELATED_PREVIEW_LIMIT],
  );
  if (!record) return null;
  const row = JSON.parse(record[0] as string) as CoreRow;

  const {
    course,
    relatedCount,
    semesterName,
    semesterStart,
    semesterEnd,
    teachers,
    adminClasses,
    campus,
    roomType,
    teachLanguage,
    examMode,
    openDepartment,
    exams,
    relatedPreview,
    scheduleRows,
    ...section
  } = row;
  const localized = (name: Name | null) =>
    name && toLocalizedNameDto(name, locale);
  return {
    ...section,
    campus: campus && toLocalizedCampusName(campus, locale),
    roomType: localized(roomType),
    teachLanguage: localized(teachLanguage),
    examMode: localized(examMode),
    openDepartment: localized(openDepartment),
    exams: toSectionPageExams(exams, locale),
    schedules: toSectionPageSchedules(scheduleRows, locale),
    course: {
      id: course.id,
      jwId: course.jwId,
      ...toLocalizedNameDto(course, locale),
      _count: { sections: relatedCount },
      sections: toRelatedSectionPreview(relatedPreview, locale),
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

function toRelatedSectionPreview(
  { sections, instructors }: RelatedSectionRows,
  locale: AppLocale,
) {
  type Instructor = ReturnType<typeof toLocalizedNameDto> & { id: number };
  const instructorsBySection = new Map<number, Instructor[]>();
  for (const { id, sectionId, ...name } of instructors) {
    const instructor = { id, ...toLocalizedNameDto(name, locale) };
    const group = instructorsBySection.get(sectionId);
    if (group) group.push(instructor);
    else instructorsBySection.set(sectionId, [instructor]);
  }

  return sections.map(({ id, ...section }) => ({
    ...section,
    teachers: instructorsBySection.get(id) ?? [],
  }));
}

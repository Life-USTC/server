import { Prisma, type Semester } from "@/generated/prisma/client";
import { type DbDateFields, utcTimestamp } from "@/lib/db/sql-json-dates";
import type { sectionCatalogInclude } from "./academic-query-includes";

// Public columns deliberately exclude official profile data.
const courseColumns = Prisma.sql`
  c.id, c."jwId", c.code, c."categoryId", c."classTypeId", c."classifyId",
  c."educationLevelId", c."gradationId", c."typeId", c."nameCn", c."nameEn"
`;

const sectionColumns = Prisma.sql`
  s.id, s."jwId", s."retiredAt", s.code,
  s."bizTypeId", s.credits, s.period, s."requiredWeeks",
  s."catalogAdminClasses", s."periodsPerWeek", s."timesPerWeek", s."stdCount",
  s."limitCount", s."graduateAndPostgraduate", s."dateTimePlaceText",
  s."dateTimePlacePersonText", s."actualPeriods", s."theoryPeriods",
  s."practicePeriods", s."experimentPeriods", s."machinePeriods",
  s."designPeriods", s."testPeriods", s."scheduleState", s."suggestScheduleWeeks",
  s."suggestScheduleWeekInfo", s."scheduleJsonParams", s."selectedStdCount",
  s.remark, s."scheduleRemark", s."courseId", s."semesterId", s."campusId",
  s."examModeId", s."openDepartmentId", s."teachLanguageId", s."roomTypeId"
`;

export const restSectionCourseProjection = Prisma.sql`
  CROSS JOIN LATERAL (SELECT ${sectionColumns}) projected_section
  CROSS JOIN LATERAL (SELECT ${courseColumns}) projected_course
`;

const courseClassificationColumns = Prisma.sql`
  (SELECT to_jsonb(v) FROM "EducationLevel" v WHERE v.id = c."educationLevelId") AS "educationLevel",
  (SELECT to_jsonb(v) FROM "CourseCategory" v WHERE v.id = c."categoryId") AS category,
  (SELECT to_jsonb(v) FROM "CourseClassify" v WHERE v.id = c."classifyId") AS classify,
  (SELECT to_jsonb(v) FROM "ClassType" v WHERE v.id = c."classTypeId") AS "classType",
  (SELECT to_jsonb(v) FROM "CourseGradation" v WHERE v.id = c."gradationId") AS gradation,
  (SELECT to_jsonb(v) FROM "CourseType" v WHERE v.id = c."typeId") AS type
`;

type SectionDates = {
  retiredAt: string | null;
  semester: DbDateFields<Semester, "startDate" | "endDate"> | null;
};

export function restoreSectionDates<T extends SectionDates>(raw: T) {
  const { semester, retiredAt, ...section } = raw;
  return {
    ...section,
    retiredAt: utcTimestamp(retiredAt),
    semester: semester && {
      ...semester,
      startDate: semester.startDate ? new Date(semester.startDate) : null,
      endDate: semester.endDate ? new Date(semester.endDate) : null,
    },
  };
}

type Section = Prisma.SectionGetPayload<{
  include: typeof sectionCatalogInclude;
}>;
export type RawSection = DbDateFields<
  Omit<Section, "officialProfile" | "course" | "semester">,
  "retiredAt"
> & {
  course: Omit<Section["course"], "officialProfile" | "officialCatalogOnly">;
  semester: DbDateFields<
    NonNullable<Section["semester"]>,
    "startDate" | "endDate"
  > | null;
};

// The compact calendar projects only fields consumed by personal events
// and MCP. Keep the narrower shape visible to callers of the shared mapper.
export type CalendarSection = Pick<
  RawSection,
  | "id"
  | "jwId"
  | "retiredAt"
  | "code"
  | "campusId"
  | "openDepartmentId"
  | "course"
  | "semester"
  | "campus"
  | "openDepartment"
  | "examMode"
  | "teachLanguage"
>;

/** The supplied IDs are already limited to the requested page or calendar. */
export function sectionRowsSql(
  ids: Prisma.Sql,
  shape: "compact" | "full" = "full",
) {
  const compact = shape === "compact";
  const courseClassifications = compact
    ? Prisma.sql`
        NULL AS "educationLevel", NULL AS category, NULL AS classify,
        NULL AS "classType", NULL AS gradation, NULL AS type
      `
    : courseClassificationColumns;
  const sectionFields = compact
    ? Prisma.sql`s.id, s."jwId", s."retiredAt", s.code, s."campusId", s."openDepartmentId"`
    : sectionColumns;
  const sectionMetadata = compact
    ? Prisma.sql`NULL AS "examMode", NULL AS "teachLanguage"`
    : Prisma.sql`
        (SELECT to_jsonb(v) FROM "ExamMode" v WHERE v.id = s."examModeId") AS "examMode",
        (SELECT to_jsonb(v) FROM "TeachLanguage" v WHERE v.id = s."teachLanguageId") AS "teachLanguage"
      `;

  return Prisma.sql`
    SELECT s.id, to_jsonb(section_row) AS section
    FROM (${ids}) ids
    JOIN "Section" s ON s.id = ids."sectionId"
    JOIN "Course" c ON c.id = s."courseId"
    LEFT JOIN "Semester" semester ON semester.id = s."semesterId"
    LEFT JOIN "Campus" campus ON campus.id = s."campusId"
    LEFT JOIN "Department" department ON department.id = s."openDepartmentId"
    CROSS JOIN LATERAL (
      SELECT ${courseColumns}, ${courseClassifications}
    ) course_row
    CROSS JOIN LATERAL (
      SELECT ${sectionFields}, course_row AS course, semester, campus,
             department AS "openDepartment", ${sectionMetadata}
    ) section_row
  `;
}

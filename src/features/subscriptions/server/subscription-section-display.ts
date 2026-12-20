import type { sectionCatalogInclude } from "@/features/catalog/server/academic-query-includes";
import { toCampusDto } from "@/features/catalog/server/academic-summary-dto-mappers";
import { Prisma } from "@/generated/prisma/client";
import type { AppLocale } from "@/i18n/config";
import { toLocalizedNameDto } from "@/lib/localized-name";
import { restSectionCourseProjection } from "./subscription-rest-academic-projection";

type Section = Prisma.SectionGetPayload<{
  include: typeof sectionCatalogInclude;
}>;
export type DbDateFields<Row, Keys extends keyof Row> = Omit<Row, Keys> & {
  [Key in Keys]: null extends Row[Key] ? string | null : string;
};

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

export function restoreSectionDates<T extends CalendarSection>(raw: T) {
  const { semester, retiredAt, ...section } = raw;
  return {
    ...section,
    retiredAt: retiredAt ? new Date(`${retiredAt}Z`) : null,
    semester: semester && {
      ...semester,
      startDate: semester.startDate ? new Date(semester.startDate) : null,
      endDate: semester.endDate ? new Date(semester.endDate) : null,
    },
  };
}

export function restoreSection<T extends CalendarSection>(
  raw: T,
  locale: AppLocale,
) {
  const { course, ...section } = restoreSectionDates(raw);
  function named<T extends { nameCn: string; nameEn: string | null }>(
    row: T | null,
  ) {
    return row && { ...row, ...toLocalizedNameDto(row, locale) };
  }
  return {
    ...section,
    course: {
      ...course,
      ...toLocalizedNameDto(course, locale),
      educationLevel: named(course.educationLevel),
      category: named(course.category),
      classify: named(course.classify),
      classType: named(course.classType),
      gradation: named(course.gradation),
      type: named(course.type),
    },
    campus: toCampusDto(section.campus, locale),
    openDepartment: named(section.openDepartment),
    examMode: named(section.examMode),
    teachLanguage: named(section.teachLanguage),
  };
}

// Both projections resolve only distinct sections already on the page.
const selectedSections = Prisma.sql`
  FROM (SELECT DISTINCT "sectionId" FROM page_rows) ids
  JOIN "Section" s ON s.id = ids."sectionId"
  JOIN "Course" c ON c.id = s."courseId"
  ${restSectionCourseProjection}
  LEFT JOIN "Semester" semester ON semester.id = s."semesterId"
  LEFT JOIN "Campus" campus ON campus.id = s."campusId"
  LEFT JOIN "Department" department ON department.id = s."openDepartmentId"
`;

// Compact calendar entries deliberately omit classification labels and
// teaching-language details, including in MCP's default representation.
export const compactPageSectionsSql = Prisma.sql`
  SELECT s.id, to_jsonb(section_row) AS section
  ${selectedSections}
  CROSS JOIN LATERAL (
    SELECT projected_course.*, NULL AS "educationLevel", NULL AS category,
           NULL AS classify, NULL AS "classType", NULL AS gradation, NULL AS type
  ) course_row
  CROSS JOIN LATERAL (
    SELECT s.id, s."jwId", s."retiredAt", s.code, s."campusId", s."openDepartmentId",
           course_row AS course, semester, campus, department AS "openDepartment",
           NULL AS "examMode", NULL AS "teachLanguage"
  ) section_row
`;

export const pageSectionsSql = Prisma.sql`
  SELECT s.id, to_jsonb(section_row) AS section
  ${selectedSections}
  LEFT JOIN "EducationLevel" education ON education.id = c."educationLevelId"
  LEFT JOIN "CourseCategory" category ON category.id = c."categoryId"
  LEFT JOIN "CourseClassify" classify ON classify.id = c."classifyId"
  LEFT JOIN "ClassType" class_type ON class_type.id = c."classTypeId"
  LEFT JOIN "CourseGradation" gradation ON gradation.id = c."gradationId"
  LEFT JOIN "CourseType" course_type ON course_type.id = c."typeId"
  LEFT JOIN "ExamMode" exam_mode ON exam_mode.id = s."examModeId"
  LEFT JOIN "TeachLanguage" language ON language.id = s."teachLanguageId"
  CROSS JOIN LATERAL (
    SELECT projected_course.*, education AS "educationLevel", category, classify,
           class_type AS "classType", gradation, course_type AS type
  ) course_row
  CROSS JOIN LATERAL (
    SELECT projected_section.*, course_row AS course, semester, campus,
           department AS "openDepartment", exam_mode AS "examMode",
           language AS "teachLanguage"
  ) section_row
`;

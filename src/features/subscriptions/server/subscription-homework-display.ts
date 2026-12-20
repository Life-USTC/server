import type { sectionCatalogInclude } from "@/features/catalog/server/academic-query-includes";
import { toCampusDto } from "@/features/catalog/server/academic-summary-dto-mappers";
import { type Description, Prisma, type User } from "@/generated/prisma/client";
import type { AppLocale } from "@/i18n/config";
import { prisma } from "@/lib/db/prisma";
import { toLocalizedNameDto } from "@/lib/localized-name";
import { restSectionCourseProjection } from "./subscription-rest-academic-projection";

type Editor = Pick<User, "id" | "name" | "username" | "image">;
type Section = Prisma.SectionGetPayload<{
  include: typeof sectionCatalogInclude;
}>;
type DbDateFields<Row, Keys extends keyof Row> = Omit<Row, Keys> & {
  [Key in Keys]: null extends Row[Key] ? string | null : string;
};

type RawSection = DbDateFields<
  Omit<Section, "officialProfile" | "course" | "semester">,
  "retiredAt"
> & {
  course: Omit<Section["course"], "officialProfile" | "officialCatalogOnly">;
  semester: DbDateFields<
    NonNullable<Section["semester"]>,
    "startDate" | "endDate"
  > | null;
};
type RawDisplay = {
  id: string;
  sectionId: number;
  description?: DbDateFields<
    Description,
    "createdAt" | "updatedAt" | "lastEditedAt"
  > | null;
  createdBy?: Editor | null;
  updatedBy?: Editor | null;
  deletedBy?: Editor | null;
};

function restoreSection(raw: RawSection, locale: AppLocale) {
  const { course, semester, retiredAt, ...section } = raw;
  function named<T extends { nameCn: string; nameEn: string | null }>(
    row: T | null,
  ) {
    return row && { ...row, ...toLocalizedNameDto(row, locale) };
  }
  return {
    ...section,
    retiredAt: retiredAt ? new Date(`${retiredAt}Z`) : null,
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
    semester: semester && {
      ...semester,
      startDate: semester.startDate ? new Date(semester.startDate) : null,
      endDate: semester.endDate ? new Date(semester.endDate) : null,
    },
    campus: toCampusDto(section.campus, locale),
    openDepartment: named(section.openDepartment),
    examMode: named(section.examMode),
    teachLanguage: named(section.teachLanguage),
  };
}

export async function readSubscribedHomeworkDisplay(
  ids: string[],
  locale: AppLocale,
  includeDetails: boolean,
) {
  // GraphQL only needs the section. Avoid loading description and editor rows for it.
  const homeworkRows = includeDetails
    ? Prisma.sql`
      SELECT jsonb_agg(jsonb_build_object(
        'id', h.id, 'sectionId', h."sectionId",
        'description', to_jsonb(d),
        'createdBy', to_jsonb(created), 'updatedBy', to_jsonb(updated),
        'deletedBy', to_jsonb(deleted)
      ))
      FROM selected h
      LEFT JOIN "Description" d ON d."homeworkId" = h.id
      LEFT JOIN LATERAL (
        SELECT id, name, username, image FROM "User" WHERE id = h."createdById"
      ) created ON true
      LEFT JOIN LATERAL (
        SELECT id, name, username, image FROM "User" WHERE id = h."updatedById"
      ) updated ON true
      LEFT JOIN LATERAL (
        SELECT id, name, username, image FROM "User" WHERE id = h."deletedById"
      ) deleted ON true
    `
    : Prisma.sql`
      SELECT jsonb_agg(jsonb_build_object('id', id, 'sectionId', "sectionId"))
      FROM selected
    `;
  const [result] = await prisma.$queryRaw<
    [{ homeworks: RawDisplay[]; sections: RawSection[] }]
  >`
    WITH selected AS MATERIALIZED (
      SELECT id, "sectionId", "createdById", "updatedById", "deletedById"
      FROM "Homework"
      WHERE id = ANY(${ids})
    )
    SELECT COALESCE((
      ${homeworkRows}
    ), '[]'::jsonb) AS homeworks,
    COALESCE((
      SELECT jsonb_agg(to_jsonb(projected_section) || jsonb_build_object(
        'course', to_jsonb(projected_course) || jsonb_build_object(
          'educationLevel', to_jsonb(education), 'category', to_jsonb(category),
          'classify', to_jsonb(classify), 'classType', to_jsonb(class_type),
          'gradation', to_jsonb(gradation), 'type', to_jsonb(course_type)
        ),
        'semester', to_jsonb(semester), 'campus', to_jsonb(campus),
        'openDepartment', to_jsonb(department), 'examMode', to_jsonb(exam_mode),
        'teachLanguage', to_jsonb(language)
      ))
      FROM (SELECT DISTINCT "sectionId" FROM selected) ids
      JOIN "Section" s ON s.id = ids."sectionId"
      JOIN "Course" c ON c.id = s."courseId"
      ${restSectionCourseProjection}
      LEFT JOIN "EducationLevel" education ON education.id = c."educationLevelId"
      LEFT JOIN "CourseCategory" category ON category.id = c."categoryId"
      LEFT JOIN "CourseClassify" classify ON classify.id = c."classifyId"
      LEFT JOIN "ClassType" class_type ON class_type.id = c."classTypeId"
      LEFT JOIN "CourseGradation" gradation ON gradation.id = c."gradationId"
      LEFT JOIN "CourseType" course_type ON course_type.id = c."typeId"
      LEFT JOIN "Semester" semester ON semester.id = s."semesterId"
      LEFT JOIN "Campus" campus ON campus.id = s."campusId"
      LEFT JOIN "Department" department ON department.id = s."openDepartmentId"
      LEFT JOIN "ExamMode" exam_mode ON exam_mode.id = s."examModeId"
      LEFT JOIN "TeachLanguage" language ON language.id = s."teachLanguageId"
    ), '[]'::jsonb) AS sections
  `;
  const sections = new Map(
    result.sections.map((raw) => [raw.id, restoreSection(raw, locale)]),
  );
  return new Map(
    result.homeworks.flatMap(({ id, sectionId, description, ...authors }) => {
      const section = sections.get(sectionId);
      if (!section) return [];
      return [
        [
          id,
          {
            ...authors,
            section,
            description: description && {
              ...description,
              createdAt: new Date(`${description.createdAt}Z`),
              updatedAt: new Date(`${description.updatedAt}Z`),
              lastEditedAt: description.lastEditedAt
                ? new Date(`${description.lastEditedAt}Z`)
                : null,
            },
          },
        ],
      ];
    }),
  );
}

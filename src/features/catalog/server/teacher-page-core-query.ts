import type { AppLocale } from "@/i18n/config";
import { withRuntimeDatabaseAdapter } from "@/lib/db/prisma-adapter";
import { toLocalizedNameDto } from "@/lib/localized-name";

type Name = { nameCn: string; nameEn: string | null };

type TeacherCoreRow = Name & {
  id: number;
  email: string | null;
  telephone: string | null;
  mobile: string | null;
  address: string | null;
  department: Name | null;
  teacherTitle: Name | null;
  sectionCount: number;
  sections: {
    jwId: number;
    code: string;
    credits: number | null;
    course: Name;
    semester: { nameCn: string } | null;
    teachers: Name[];
  }[];
};

export function queryTeacherPageCore(
  id: number,
  offset: number,
  limit: number,
) {
  return withRuntimeDatabaseAdapter("app", async (db) => {
    // Match TEACHER_SECTION_HISTORY_ORDER before resolving co-instructor names.
    // Include retired offerings in the count and page.
    // Map non-finite credits to null as in the page's JSON serialization.
    const result = await db.queryRaw({
      sql: `
        SELECT row_to_json(core) FROM (
          SELECT teacher.id, teacher."nameCn", teacher."nameEn",
            teacher.email, teacher.telephone, teacher.mobile, teacher.address,
            CASE WHEN department.id IS NOT NULL THEN
              json_build_object('nameCn', department."nameCn", 'nameEn', department."nameEn")
            END AS department,
            CASE WHEN title.id IS NOT NULL THEN
              json_build_object('nameCn', title."nameCn", 'nameEn', title."nameEn")
            END AS "teacherTitle",
            (SELECT count(*) FROM "_SectionTeachers" WHERE "B" = teacher.id) AS "sectionCount",
            COALESCE((
              SELECT json_agg(json_build_object(
                'jwId', page."jwId", 'code', page.code,
                'credits', CASE WHEN page.credits > '-Infinity'::float8
                  AND page.credits < 'Infinity'::float8 THEN page.credits END,
                'course', json_build_object('nameCn', page."courseNameCn", 'nameEn', page."courseNameEn"),
                'semester', CASE WHEN page."semesterName" IS NOT NULL THEN
                  json_build_object('nameCn', page."semesterName")
                END,
                'teachers', COALESCE((
                  SELECT json_agg(
                    json_build_object('nameCn', instructor."nameCn", 'nameEn', instructor."nameEn")
                    ORDER BY membership."B"
                  )
                  FROM "_SectionTeachers" membership
                  JOIN "Teacher" instructor ON instructor.id = membership."B"
                  WHERE membership."A" = page.id
                ), '[]'::json)
              ) ORDER BY page."semesterStart" DESC NULLS LAST, page."semesterJwId" DESC,
                page."courseNameCn", page."jwId")
              FROM (
                SELECT section.id, section."jwId", section.code, section.credits,
                  course."nameCn" AS "courseNameCn", course."nameEn" AS "courseNameEn",
                  semester."nameCn" AS "semesterName",
                  semester."startDate" AS "semesterStart", semester."jwId" AS "semesterJwId"
                FROM "_SectionTeachers" membership
                JOIN "Section" section ON section.id = membership."A"
                JOIN "Course" course ON course.id = section."courseId"
                LEFT JOIN "Semester" semester ON semester.id = section."semesterId"
                WHERE membership."B" = teacher.id
                ORDER BY "semesterStart" DESC NULLS LAST, "semesterJwId" DESC,
                  "courseNameCn", section."jwId"
                LIMIT $3 OFFSET $2::bigint
              ) page
            ), '[]'::json) AS sections
          FROM "Teacher" teacher
          LEFT JOIN "Department" department ON department.id = teacher."departmentId"
          LEFT JOIN "TeacherTitle" title ON title.id = teacher."teacherTitleId"
          WHERE teacher.id = $1
        ) core
      `,
      args: [id, offset, limit],
      argTypes: [
        { scalarType: "int", arity: "scalar" },
        { scalarType: "bigint", arity: "scalar" },
        { scalarType: "int", arity: "scalar" },
      ],
    });
    const row = result.rows[0];
    return row ? (JSON.parse(row[0] as string) as TeacherCoreRow) : null;
  });
}

export function toTeacherPageCore(
  {
    id,
    email,
    telephone,
    mobile,
    address,
    department,
    teacherTitle,
    sections,
    sectionCount,
    ...name
  }: TeacherCoreRow,
  locale: AppLocale,
) {
  const localized = (value: Name | null) =>
    value && toLocalizedNameDto(value, locale);
  return {
    id,
    ...toLocalizedNameDto(name, locale),
    email,
    telephone,
    mobile,
    address,
    department: localized(department),
    teacherTitle: localized(teacherTitle),
    _count: { sections: sectionCount },
    sections: sections.map(({ course, teachers, ...section }) => ({
      ...section,
      course: toLocalizedNameDto(course, locale),
      teachers: teachers.map((teacher) => toLocalizedNameDto(teacher, locale)),
    })),
  };
}

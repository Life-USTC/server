import { withRuntimeDatabaseAdapter } from "@/lib/db/prisma-adapter";
import { getCanonicalOrigin } from "@/lib/site-url";
import { cachedCatalogRuntimeData } from "./catalog-runtime-cache";

export function getSemesterSectionIndex(semesterJwId: number) {
  return cachedCatalogRuntimeData(
    "catalog:semester-section-index",
    String(semesterJwId),
    getCanonicalOrigin(),
    () => readSectionIndex(semesterJwId),
    { shouldCacheResult: (index) => index !== null },
  );
}

function readSectionIndex(semesterJwId: number) {
  return withRuntimeDatabaseAdapter("app", async (db) => {
    // Read one snapshot. An existing semester with no active sections yields
    // one row containing [], while an unknown semester yields no row.
    const result = await db.queryRaw({
      sql: `
        SELECT COALESCE((
          SELECT json_agg(json_build_object(
            'jwId', section."jwId",
            'code', section.code,
            'course', json_build_object('code', course.code, 'nameCn', course."nameCn"),
            'teachers', COALESCE((
              SELECT json_agg(json_build_object('nameCn', teacher."nameCn") ORDER BY teacher."jwId")
              FROM "_SectionTeachers" link
              JOIN "Teacher" teacher ON teacher.id = link."B"
              WHERE link."A" = section.id
            ), '[]'::json)
          ) ORDER BY section."jwId")
          FROM "Section" section
          JOIN "Course" course ON course.id = section."courseId"
          WHERE section."semesterId" = semester.id AND section."retiredAt" IS NULL
        ), '[]'::json)
        FROM "Semester" semester
        WHERE semester."jwId" = $1
      `,
      args: [semesterJwId],
      argTypes: [{ scalarType: "int", arity: "scalar" }],
    });
    const row = result.rows[0];
    if (!row) return null;
    const sections: unknown = JSON.parse(row[0] as string);
    return { semesterJwId, sections };
  });
}

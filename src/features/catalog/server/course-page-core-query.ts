import { z } from "zod";
import { coursePageCore } from "@/generated/prisma/sql/coursePageCore";
import type { AppLocale } from "@/i18n/config";
import { toLocalizedCampusName } from "@/lib/academic-campus";
import { withRuntimeDatabaseAdapter } from "@/lib/db/prisma-adapter";
import { typedStatement } from "@/lib/db/typed-statement";
import { toLocalizedNameDto } from "@/lib/localized-name";
import { toOfficialAcademicProfile } from "./official-academic-profile";

const nameSchema = z.object({
  nameCn: z.string(),
  nameEn: z.string().nullable(),
});
type Name = z.infer<typeof nameSchema>;

const courseCoreSchema = nameSchema.extend({
  id: z.number(),
  jwId: z.number(),
  code: z.string(),
  officialProfile: z.unknown(),
  educationLevel: nameSchema.nullable(),
  category: nameSchema.nullable(),
  classType: nameSchema.nullable(),
  type: nameSchema.nullable(),
  sectionCount: z.number(),
  sections: z.array(
    z.object({
      jwId: z.number(),
      code: z.string(),
      stdCount: z.number().nullable(),
      limitCount: z.number().nullable(),
      semester: z.object({ nameCn: z.string() }).nullable(),
      campus: nameSchema.extend({ jwId: z.number() }).nullable(),
      teachers: z.array(nameSchema),
    }),
  ),
});
type CourseCoreRow = z.infer<typeof courseCoreSchema>;

export function queryCoursePageCore(
  jwId: number,
  offset: number,
  limit: number,
) {
  return withRuntimeDatabaseAdapter("app", async (db) => {
    // Match COURSE_SECTION_HISTORY_ORDER. Resolve teacher names only for the
    // requested page. The count includes retired offerings and all other pages.
    const result = await db.queryRaw(
      typedStatement(coursePageCore(jwId, offset, limit), [
        { scalarType: "int", arity: "scalar" },
        { scalarType: "bigint", arity: "scalar" },
        { scalarType: "int", arity: "scalar" },
      ]),
    );
    const row = result.rows[0];
    if (!row) return null;
    const [json] = row;
    if (typeof json !== "string") throw new Error("Invalid course core row");
    return courseCoreSchema.parse(JSON.parse(json));
  });
}

export function toCoursePageCore(
  {
    educationLevel,
    category,
    classType,
    type,
    officialProfile,
    sectionCount,
    sections,
    ...course
  }: CourseCoreRow,
  locale: AppLocale,
) {
  const localized = (name: Name | null) =>
    name && toLocalizedNameDto(name, locale);
  const courseDto = {
    id: course.id,
    jwId: course.jwId,
    code: course.code,
    ...toLocalizedNameDto(course, locale),
    educationLevel: localized(educationLevel),
    category: localized(category),
    classType: localized(classType),
    type: localized(type),
    _count: { sections: sectionCount },
    sections: sections.map(({ campus, teachers, ...section }) => ({
      ...section,
      campus: campus && toLocalizedCampusName(campus, locale),
      teachers: teachers.map((teacher) => toLocalizedNameDto(teacher, locale)),
    })),
  };
  return {
    course: courseDto,
    officialProfile: toOfficialAcademicProfile(officialProfile),
  };
}

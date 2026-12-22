import { z } from "zod";
import { teacherPageCore } from "@/generated/prisma/sql/teacherPageCore";
import type { AppLocale } from "@/i18n/config";
import { withRuntimeDatabaseAdapter } from "@/lib/db/prisma-adapter";
import { typedStatement } from "@/lib/db/typed-statement";
import { toLocalizedNameDto } from "@/lib/localized-name";

const nameSchema = z.object({
  nameCn: z.string(),
  nameEn: z.string().nullable(),
});
type Name = z.infer<typeof nameSchema>;

const teacherCoreSchema = nameSchema.extend({
  id: z.number(),
  email: z.string().nullable(),
  telephone: z.string().nullable(),
  mobile: z.string().nullable(),
  address: z.string().nullable(),
  department: nameSchema.nullable(),
  teacherTitle: nameSchema.nullable(),
  sectionCount: z.number(),
  sections: z.array(
    z.object({
      jwId: z.number(),
      code: z.string(),
      credits: z.number().nullable(),
      course: nameSchema,
      semester: z.object({ nameCn: z.string() }).nullable(),
      teachers: z.array(nameSchema),
    }),
  ),
});
type TeacherCoreRow = z.infer<typeof teacherCoreSchema>;

export function queryTeacherPageCore(
  id: number,
  offset: number,
  limit: number,
) {
  return withRuntimeDatabaseAdapter("app", async (db) => {
    // Match TEACHER_SECTION_HISTORY_ORDER before resolving co-instructor names.
    // Include retired offerings in the count and page.
    // Map non-finite credits to null as in the page's JSON serialization.
    const result = await db.queryRaw(
      typedStatement(teacherPageCore(id, offset, limit), [
        { scalarType: "int", arity: "scalar" },
        { scalarType: "bigint", arity: "scalar" },
        { scalarType: "int", arity: "scalar" },
      ]),
    );
    const row = result.rows[0];
    if (!row) return null;
    const [json] = row;
    if (typeof json !== "string") throw new Error("Invalid teacher core row");
    return teacherCoreSchema.parse(JSON.parse(json));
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

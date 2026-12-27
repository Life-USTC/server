import { z } from "zod";
import { coursePageCore } from "@/generated/prisma/sql/coursePageCore";
import { teacherPageCore } from "@/generated/prisma/sql/teacherPageCore";
import { type AppLocale, DEFAULT_LOCALE } from "@/i18n/config";
import { toLocalizedCampusName } from "@/lib/academic-campus";
import {
  type RuntimeDatabaseAdapter,
  withRuntimeDatabaseAdapter,
} from "@/lib/db/prisma-adapter";
import { typedStatement } from "@/lib/db/typed-statement";
import { toLocalizedNameDto } from "@/lib/localized-name";
import { runCloudflareTraceSpan } from "@/lib/ports/runtime";
import { PUBLIC_DETAIL_SECTION_PREVIEW_LIMIT } from "./academic-query-includes";
import {
  isCoursePageCore,
  isTeacherPageCore,
} from "./catalog-detail-cache-validation";
import { cachedPublicDetailRuntimeData } from "./catalog-detail-runtime-cache";
import { toOfficialAcademicProfile } from "./official-academic-profile";

const nameSchema = z.object({
  nameCn: z.string(),
  nameEn: z.string().nullable(),
});
const nullableName = nameSchema.nullable();
const sectionSchema = z.object({
  jwId: z.number(),
  code: z.string(),
  semester: z.object({ nameCn: z.string() }).nullable(),
  teachers: z.array(nameSchema),
});
const coreSchema = nameSchema.extend({
  id: z.number(),
  sectionCount: z.number(),
});

const courseCoreSchema = coreSchema.extend({
  jwId: z.number(),
  code: z.string(),
  officialProfile: z.unknown(),
  educationLevel: nullableName,
  category: nullableName,
  classType: nullableName,
  type: nullableName,
  sections: z.array(
    sectionSchema.extend({
      stdCount: z.number().nullable(),
      limitCount: z.number().nullable(),
      campus: nameSchema.extend({ jwId: z.number() }).nullable(),
    }),
  ),
});

const teacherCoreSchema = coreSchema.extend({
  email: z.string().nullable(),
  telephone: z.string().nullable(),
  mobile: z.string().nullable(),
  address: z.string().nullable(),
  department: nullableName,
  teacherTitle: nullableName,
  sections: z.array(
    sectionSchema.extend({
      credits: z.number().nullable(),
      course: nameSchema,
    }),
  ),
});

function localize(name: z.infer<typeof nullableName>, locale: AppLocale) {
  return name && toLocalizedNameDto(name, locale);
}

function toCoursePageCore(
  {
    educationLevel,
    category,
    classType,
    type,
    officialProfile,
    sectionCount,
    sections,
    ...course
  }: z.infer<typeof courseCoreSchema>,
  locale: AppLocale,
) {
  return {
    course: {
      id: course.id,
      jwId: course.jwId,
      code: course.code,
      ...toLocalizedNameDto(course, locale),
      educationLevel: localize(educationLevel, locale),
      category: localize(category, locale),
      classType: localize(classType, locale),
      type: localize(type, locale),
      _count: { sections: sectionCount },
      sections: sections.map(
        ({ jwId, code, stdCount, limitCount, semester, campus, teachers }) => ({
          jwId,
          code,
          stdCount,
          limitCount,
          semester,
          campus: campus && toLocalizedCampusName(campus, locale),
          teachers: teachers.map((teacher) =>
            toLocalizedNameDto(teacher, locale),
          ),
        }),
      ),
    },
    officialProfile: toOfficialAcademicProfile(officialProfile),
  };
}

function toTeacherPageCore(
  {
    email,
    telephone,
    mobile,
    address,
    department,
    teacherTitle,
    sections,
    sectionCount,
    ...teacher
  }: z.infer<typeof teacherCoreSchema>,
  locale: AppLocale,
) {
  return {
    id: teacher.id,
    ...toLocalizedNameDto(teacher, locale),
    email,
    telephone,
    mobile,
    address,
    department: localize(department, locale),
    teacherTitle: localize(teacherTitle, locale),
    _count: { sections: sectionCount },
    sections: sections.map(
      ({ jwId, code, credits, semester, course, teachers }) => ({
        jwId,
        code,
        credits,
        semester,
        course: toLocalizedNameDto(course, locale),
        teachers: teachers.map((instructor) =>
          toLocalizedNameDto(instructor, locale),
        ),
      }),
    ),
  };
}

function cachedPageCore<Row, Core>({
  kind,
  read,
  schema,
  project,
  validateResult,
  countSections,
}: {
  kind: "course" | "teacher";
  read: (
    db: RuntimeDatabaseAdapter,
    id: number,
    offset: number,
    limit: number,
  ) => ReturnType<RuntimeDatabaseAdapter["queryRaw"]>;
  schema: z.ZodType<Row>;
  project: (row: Row, locale: AppLocale) => Core;
  validateResult: (core: unknown) => boolean;
  countSections: (core: Core) => number;
}) {
  const attributes = { "catalog.detail.kind": kind };
  const pageSize = PUBLIC_DETAIL_SECTION_PREVIEW_LIMIT;
  return (id: number, locale: AppLocale = DEFAULT_LOCALE, sectionsPage = 1) => {
    const offset = (sectionsPage - 1) * pageSize;
    return cachedPublicDetailRuntimeData({
      id,
      kind,
      locale,
      shape: `page-core-v4:sections-page=${sectionsPage}`,
      // Avoid persistent keys for arbitrary out-of-range pages.
      shouldCacheResult: (core) =>
        sectionsPage === 1 || offset < countSections(core),
      validateResult,
      load: async () => {
        // Each query bounds history before resolving co-instructors and counts
        // all offerings, including retired sections and those on other pages.
        const row = await runCloudflareTraceSpan(
          `catalog.detail.${kind}.query`,
          attributes,
          () =>
            withRuntimeDatabaseAdapter("app", async (db) => {
              const result = await read(db, id, offset, pageSize);
              if (!result.rows.length) return null;
              const [json] = result.rows[0];
              if (typeof json !== "string")
                throw new Error(`Invalid ${kind} core row`);
              return schema.parse(JSON.parse(json));
            }),
        );
        return row === null
          ? null
          : runCloudflareTraceSpan(
              `catalog.detail.${kind}.transform`,
              attributes,
              () => project(row, locale),
            );
      },
    });
  };
}

const pageCoreArgumentTypes = [
  { scalarType: "int", arity: "scalar" },
  { scalarType: "bigint", arity: "scalar" },
  { scalarType: "int", arity: "scalar" },
] as const;

export const getCoursePage = cachedPageCore({
  kind: "course",
  read: (db, id, offset, limit) =>
    db.queryRaw(
      typedStatement(coursePageCore(id, offset, limit), [
        ...pageCoreArgumentTypes,
      ]),
    ),
  schema: courseCoreSchema,
  project: toCoursePageCore,
  validateResult: isCoursePageCore,
  countSections: (core) => core.course._count.sections,
});

export const getTeacherPage = cachedPageCore({
  kind: "teacher",
  read: (db, id, offset, limit) =>
    db.queryRaw(
      typedStatement(teacherPageCore(id, offset, limit), [
        ...pageCoreArgumentTypes,
      ]),
    ),
  schema: teacherCoreSchema,
  project: toTeacherPageCore,
  validateResult: isTeacherPageCore,
  countSections: (core) => core._count.sections,
});

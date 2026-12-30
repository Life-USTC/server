import type { Prisma } from "@/generated/prisma/client";
import { ilike, parseIdsFilter } from "@/lib/query-filter-helpers";
import type {
  CourseListFilters,
  SectionListFilters,
} from "./course-section-filter-types";

/** Keep one cache key per selection across URL, GraphQL and MCP inputs.
 * A scalar filter narrows a plural selection. A disjoint selection needs no read.
 */
export function normalizeCatalogFilters<T extends object>(
  input: T,
  idFields: readonly string[],
): T | null {
  const filters: Record<string, unknown> = {};
  for (const [key, raw] of Object.entries(input)) {
    const value = typeof raw === "string" ? raw.trim() : raw;
    if (value == null || value === "") continue;
    const field = key.endsWith("Ids") ? key.slice(0, -1) : key;
    if (!idFields.includes(field)) {
      filters[key] = value;
      continue;
    }
    const ids = new Set(parseIdsFilter(String(value)));
    if (!ids.size) continue;
    const previous = filters[field];
    const selection =
      previous === undefined
        ? [...ids]
        : parseIdsFilter(String(previous)).filter((id) => ids.has(id));
    if (!selection.length) return null;
    filters[field] =
      selection.length === 1
        ? selection[0]
        : selection.sort((a, b) => a - b).join(",");
  }
  return filters as T;
}

export const normalizeCourseFilters = (filters: CourseListFilters) =>
  normalizeCatalogFilters(filters, [
    "educationLevelId",
    "categoryId",
    "classTypeId",
  ]);

export const normalizeSectionFilters = (filters: SectionListFilters) =>
  normalizeCatalogFilters(filters, [
    "courseId",
    "courseJwId",
    "semesterId",
    "semesterJwId",
    "campusId",
    "departmentId",
    "categoryId",
    "educationLevelId",
    "classTypeId",
    "teacherId",
  ]);

export function buildCourseListWhere(
  filters: CourseListFilters,
): Prisma.CourseWhereInput | undefined {
  const { search, educationLevelId, categoryId, classTypeId, name, code } =
    filters;
  const where: Prisma.CourseWhereInput = {};

  if (search) {
    where.OR = [
      { nameCn: ilike(search) },
      { nameEn: ilike(search) },
      { code: ilike(search) },
    ];
  }

  if (name)
    where.AND = [{ OR: [{ nameCn: ilike(name) }, { nameEn: ilike(name) }] }];
  if (code) where.code = ilike(code);
  where.educationLevelId = catalogIdCondition(educationLevelId);
  where.categoryId = catalogIdCondition(categoryId);
  where.classTypeId = catalogIdCondition(classTypeId);
  for (const key of ["educationLevelId", "categoryId", "classTypeId"] as const)
    if (where[key] === undefined) delete where[key];

  return Object.keys(where).length > 0 ? where : undefined;
}
function catalogIdCondition(value: number | string | null | undefined) {
  const ids = [
    ...new Set(
      parseIdsFilter(typeof value === "number" ? String(value) : value),
    ),
  ];
  return ids.length === 0 ? undefined : ids.length === 1 ? ids[0] : { in: ids };
}

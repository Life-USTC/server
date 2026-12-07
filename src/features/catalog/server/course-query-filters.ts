import type { CourseListFilters } from "@/features/catalog/server/course-section-filter-types";
import type { Prisma } from "@/generated/prisma/client";
import { ilike } from "@/lib/query-filter-helpers";

import {
  catalogIdCondition,
  normalizeCatalogFilters,
} from "./catalog-query-filters";

export const normalizeCourseFilters = (filters: CourseListFilters) =>
  normalizeCatalogFilters(filters, [
    "educationLevelId",
    "categoryId",
    "classTypeId",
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

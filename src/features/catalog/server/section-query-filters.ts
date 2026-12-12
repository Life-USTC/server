import type { SectionListFilters } from "@/features/catalog/server/course-section-filter-types";
import { buildSectionSearchWhere } from "@/features/catalog/server/section-search-query";
import type { Prisma } from "@/generated/prisma/client";
import {
  buildJwIdFilter,
  buildRelatedFilter,
  parseIdsFilter,
} from "@/lib/query-filter-helpers";
import {
  catalogIdCondition,
  catalogNumericCondition,
  normalizeCatalogFilters,
} from "./catalog-query-filters";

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

export function buildSectionListQuery(filters: SectionListFilters): {
  where: Prisma.SectionWhereInput;
  orderBy?: ReturnType<typeof buildSectionSearchWhere>["orderBy"];
} {
  const {
    courseId,
    courseJwId,
    semesterId,
    semesterJwId,
    campusId,
    departmentId,
    categoryId,
    educationLevelId,
    classTypeId,
    teacherId,
    teacherCode,
    teacher,
    courseCode,
    sectionCode,
    credits,
    sort,
    order,
    ids,
    jwIds,
    search,
  } = filters;
  const where: Prisma.SectionWhereInput = { retiredAt: null };

  where.courseId = catalogIdCondition(courseId);
  const courseFilter = buildJwIdFilter(courseJwId);
  if (courseFilter) {
    where.course = courseFilter;
  }

  where.semesterId = catalogIdCondition(semesterId);
  const semesterFilter = buildJwIdFilter(semesterJwId);
  if (semesterFilter) {
    where.semester = semesterFilter;
  }

  where.campusId = catalogIdCondition(campusId);
  where.openDepartmentId = catalogIdCondition(departmentId);

  const courseMetadataFilter: Prisma.CourseWhereInput = {};
  courseMetadataFilter.categoryId = catalogIdCondition(categoryId);
  courseMetadataFilter.educationLevelId = catalogIdCondition(educationLevelId);
  courseMetadataFilter.classTypeId = catalogIdCondition(classTypeId);

  for (const key of [
    "courseId",
    "semesterId",
    "campusId",
    "openDepartmentId",
  ] as const)
    if (where[key] === undefined) delete where[key];
  for (const key of ["categoryId", "classTypeId", "educationLevelId"] as const)
    if (courseMetadataFilter[key] === undefined)
      delete courseMetadataFilter[key];
  for (const key of ["stdCount", "limitCount"] as const) {
    const condition = catalogNumericCondition(
      filters[key],
      filters[`${key}Op`],
      filters[`${key}Max`],
    );
    if (condition !== undefined) where[key] = condition;
  }
  const teacherFilter = buildRelatedFilter("id", teacherId, teacherCode);
  if (teacherFilter) {
    where.teachers = {
      some: teacherFilter,
    };
  }

  const parsedIds = parseIdsFilter(ids);
  if (parsedIds.length > 0) {
    where.id = { in: parsedIds };
  }
  const parsedJwIds = parseIdsFilter(jwIds);
  if (parsedJwIds.length > 0) {
    where.jwId = { in: parsedJwIds };
  }

  const searchFilters = buildSectionSearchWhere(search ?? undefined, {
    teacher,
    courseCode,
    sectionCode,
    credits,
    creditsOp: filters.creditsOp,
    creditsMax: filters.creditsMax,
    sort,
    order,
  });
  const extraAnd: Prisma.SectionWhereInput[] = [];
  if (filters.courseName)
    extraAnd.push({
      course: {
        OR: [
          { nameCn: { contains: filters.courseName, mode: "insensitive" } },
          { nameEn: { contains: filters.courseName, mode: "insensitive" } },
        ],
      },
    });
  if (Object.keys(courseMetadataFilter).length > 0) {
    extraAnd.push({ course: courseMetadataFilter });
  }
  if (searchFilters.where?.AND) {
    const searchAnd = Array.isArray(searchFilters.where.AND)
      ? searchFilters.where.AND
      : [searchFilters.where.AND];
    extraAnd.push(...searchAnd);
  }
  if (extraAnd.length > 0) {
    where.AND = extraAnd;
  }

  return {
    where,
    orderBy: searchFilters.orderBy,
  };
}

import { cachedCatalogRuntimeData } from "@/features/catalog/server/catalog-runtime-cache";
import { entityNameSelect } from "@/features/section-detail/server/section-page-name-selects";
import type { AppLocale } from "@/i18n/config";
import { getPrisma } from "@/lib/db/prisma";
import { toLoadData } from "@/lib/load-data-utils";

export function getCourseListFilterOptions(locale: AppLocale, origin: string) {
  return cachedCatalogRuntimeData(
    `catalog:courses-filter-options:${locale}`,
    "options-v2",
    origin,
    async () => {
      const prisma = getPrisma(locale);
      const [educationLevels, categories, classTypes] = await Promise.all([
        prisma.educationLevel.findMany({
          select: entityNameSelect,
          orderBy: { nameCn: "asc" },
        }),
        prisma.courseCategory.findMany({
          select: entityNameSelect,
          orderBy: { nameCn: "asc" },
        }),
        prisma.classType.findMany({
          select: entityNameSelect,
          orderBy: { nameCn: "asc" },
        }),
      ]);
      return toLoadData({ educationLevels, categories, classTypes });
    },
  );
}

export function getSectionListFilterOptions(locale: AppLocale, origin: string) {
  return cachedCatalogRuntimeData(
    `catalog:sections-filter-options:${locale}`,
    "options-v2",
    origin,
    async () => {
      const prisma = getPrisma(locale);
      const [
        semesters,
        campuses,
        departments,
        categories,
        educationLevels,
        classTypes,
      ] = await Promise.all([
        prisma.semester.findMany({
          select: { id: true, nameCn: true },
          take: 100,
          orderBy: { jwId: "desc" },
        }),
        prisma.campus.findMany({
          select: entityNameSelect,
          where: { sections: { some: { retiredAt: null } } },
          orderBy: { nameCn: "asc" },
        }),
        prisma.department.findMany({
          select: entityNameSelect,
          where: { sections: { some: { retiredAt: null } } },
          orderBy: { nameCn: "asc" },
        }),
        prisma.courseCategory.findMany({
          select: entityNameSelect,
          where: {
            courses: { some: { sections: { some: { retiredAt: null } } } },
          },
          orderBy: { nameCn: "asc" },
        }),
        prisma.educationLevel.findMany({
          select: entityNameSelect,
          where: {
            courses: { some: { sections: { some: { retiredAt: null } } } },
          },
          orderBy: { nameCn: "asc" },
        }),
        prisma.classType.findMany({
          select: entityNameSelect,
          where: {
            courses: { some: { sections: { some: { retiredAt: null } } } },
          },
          orderBy: { nameCn: "asc" },
        }),
      ]);
      return toLoadData({
        campuses,
        categories,
        classTypes,
        departments,
        educationLevels,
        semesters,
      });
    },
  );
}

export function getTeacherListFilterOptions(locale: AppLocale, origin: string) {
  return cachedCatalogRuntimeData(
    `catalog:teachers-filter-options:${locale}`,
    "options-v2",
    origin,
    async () => {
      const prisma = getPrisma(locale);
      const [departments, teacherTitles] = await Promise.all([
        prisma.department.findMany({
          where: { teachers: { some: {} } },
          select: { id: true, nameCn: true, nameEn: true },
          orderBy: { nameCn: "asc" },
        }),
        prisma.teacherTitle.findMany({
          where: { teachers: { some: {} } },
          select: { id: true, nameCn: true, nameEn: true },
          orderBy: { nameCn: "asc" },
        }),
      ]);
      return toLoadData({ departments, teacherTitles });
    },
  );
}

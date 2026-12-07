import { cachedPublicDetailRuntimeData } from "@/features/catalog/server/catalog-detail-runtime-cache";
import type { AppLocale } from "@/i18n/config";
import { DEFAULT_LOCALE } from "@/i18n/config";
import { getPrisma } from "@/lib/db/prisma";
import { paginatedTeacherQuery } from "./academic-paginated-queries";
import {
  teacherPublicDetailSelect,
  teacherPublicListSelect,
} from "./academic-query-includes";
import { toTeacherDetailDto } from "./academic-summary-dto-mappers";
import { cachedCatalogListRead } from "./catalog-list-cache";
import { buildTeacherWhere } from "./teacher-query";

type TeacherListFilters = Parameters<typeof buildTeacherWhere>[0];

export function listTeacherSummaries({
  filters,
  locale = DEFAULT_LOCALE,
  pagination,
}: {
  filters: TeacherListFilters;
  locale?: AppLocale;
  pagination: {
    page: number;
    pageSize: number;
  };
}) {
  return cachedCatalogListRead({
    cacheInKv: !filters.search,
    filters,
    kind: "teachers",
    locale,
    pagination,
    shape: "summary",
    load: () =>
      paginatedTeacherQuery(
        pagination.page,
        pagination.pageSize,
        buildTeacherWhere(filters),
        [{ nameCn: "asc" }, { jwId: "asc" }],
        locale,
      ),
  });
}

export function findTeacherDetailById(id: number, locale = DEFAULT_LOCALE) {
  return cachedPublicDetailRuntimeData({
    id,
    kind: "teacher",
    locale,
    shape: "detail-v2",
    load: async () => {
      const teacher = await getPrisma(locale).teacher.findUnique({
        where: { id },
        select: teacherPublicDetailSelect,
      });
      return teacher ? toTeacherDetailDto(teacher, locale) : null;
    },
  });
}

export async function findTeachersByIds(
  ids: readonly number[],
  locale = DEFAULT_LOCALE,
) {
  const teachers = await getPrisma(locale).teacher.findMany({
    where: { id: { in: [...new Set(ids)] } },
    select: teacherPublicListSelect,
  });
  const byId = new Map(teachers.map((teacher) => [teacher.id, teacher]));
  return ids.map((id) => byId.get(id) ?? null);
}

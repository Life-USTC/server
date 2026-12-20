import { cachedPublicDetailRuntimeData } from "@/features/catalog/server/catalog-detail-runtime-cache";
import { Prisma } from "@/generated/prisma/client";
import type { AppLocale } from "@/i18n/config";
import { DEFAULT_LOCALE } from "@/i18n/config";
import { getPrisma, prisma } from "@/lib/db/prisma";
import { buildSqlPageResponse, type PageRow } from "@/lib/db/sql-page";
import { normalizePagination } from "@/lib/pagination";
import { teacherPublicDetailSelect } from "./academic-query-includes";
import {
  type TeacherListRecord,
  toTeacherDetailDto,
  toTeacherListDto,
} from "./academic-summary-dto-mappers";
import { catalogIdPageSql } from "./catalog-aggregate-read";
import { cachedCatalogListRead, emptyCatalogPage } from "./catalog-list-cache";
import { activeSectionCount } from "./catalog-table-query";
import {
  normalizeTeacherFilters,
  type TeacherListFilters,
} from "./teacher-query";

// Match teacherPublicListSelect exactly. The active count is computed
// for each teacher in the selected page.
const teacherFields = Prisma.sql`
  t.id, t."jwId", t."personId", t.code, t."nameCn", t."nameEn",
  t.email, t.telephone, t.mobile, t.address, t."departmentId", t."teacherTitleId",
  CASE WHEN d.id IS NOT NULL THEN json_build_object(
    'id', d.id, 'nameCn', d."nameCn", 'nameEn', d."nameEn", 'code', d.code, 'isCollege', d."isCollege"
  ) END AS department,
  CASE WHEN title.id IS NOT NULL THEN json_build_object(
    'id', title.id, 'jwId', title."jwId", 'code', title.code,
    'nameCn', title."nameCn", 'nameEn', title."nameEn", 'enabled', title.enabled
  ) END AS "teacherTitle",
  json_build_object('sections', ${activeSectionCount}) AS "_count"`;
const teacherRelations = Prisma.sql`
  LEFT JOIN "Department" d ON d.id = t."departmentId"
  LEFT JOIN "TeacherTitle" title ON title.id = t."teacherTitleId"`;

export function listTeacherSummaries({
  filters: input,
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
  const filters = normalizeTeacherFilters(input);
  if (!filters) return emptyCatalogPage(pagination);
  return cachedCatalogListRead({
    filters,
    kind: "teachers",
    locale,
    pagination,
    shape: "summary",
    load: async () => {
      const window = normalizePagination(pagination);
      const rows = await prisma.$queryRaw<PageRow<TeacherListRecord>[]>`
        SELECT page.total, ${teacherFields}
        FROM (${catalogIdPageSql("teachers", { filters }, window)}) page
        LEFT JOIN LATERAL unnest(page.ids) WITH ORDINALITY selected(id, position) ON true
        LEFT JOIN "Teacher" t ON t.id = selected.id
        ${teacherRelations}
        ORDER BY selected.position`;
      return buildSqlPageResponse(rows, "id", window, (row) =>
        toTeacherListDto(row, locale),
      );
    },
  });
}

export function findTeacherDetailById(id: number, locale = DEFAULT_LOCALE) {
  return cachedPublicDetailRuntimeData({
    cacheInKv: true,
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
  if (!ids.length) return [];
  const teachers = await getPrisma(locale).$queryRaw<TeacherListRecord[]>`
    SELECT ${teacherFields} FROM "Teacher" t
    ${teacherRelations}
    WHERE t.id = ANY(${[...new Set(ids)]}::int[])`;
  const byId = new Map(teachers.map((teacher) => [teacher.id, teacher]));
  return ids.map((id) => byId.get(id) ?? null);
}

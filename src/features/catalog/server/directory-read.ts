import { Prisma } from "@/generated/prisma/client";
import type { AppLocale } from "@/i18n/config";
import { prisma, withUserDbReadSnapshot } from "@/lib/db/prisma";
import { buildPaginatedResponse } from "@/lib/pagination";
import {
  type SectionSummaryRecord,
  toSectionSummaryDto,
} from "./academic-summary-dto-mappers";
import {
  buildCatalogTableQuery,
  type CatalogTableFilters,
} from "./catalog-table-query";
import {
  listSectionTableSummaries,
  listTeacherTableSummaries,
} from "./catalog-table-read-model";
import {
  readSectionSummaryPage,
  sectionSummaryColumns,
  sectionSummaryRelations,
} from "./section-summary-read-model";

type DirectoryInput = {
  joinedSectionIds?: number[];
  locale: AppLocale;
  filters: CatalogTableFilters;
  pagination: { page: number; pageSize: number };
};

/** Public lists use the existing cache. A personal query never enters it. */
export function directoryRead<T>(
  owner: string | undefined,
  read: () => Promise<T>,
) {
  return owner ? withUserDbReadSnapshot(owner, read) : read();
}

export const directoryTeachers = listTeacherTableSummaries;

const GROUPS_PER_PAGE = 10;
const GROUP_PREVIEW = 5;

type GroupRow = SectionSummaryRecord & {
  key: number | null;
  name: string | null;
  count: number;
  total: number;
  sections: number;
};

/** Page complete groups, never fragments of a page of sections. A co-taught
 * section belongs to each teacher's group but contributes once to the total. */
async function groupSections(
  input: DirectoryInput,
  groupBy: "teacher" | "semester",
) {
  const { filters, pagination, locale } = input;
  const teacher = groupBy === "teacher";
  const { from, where, orderBy } = buildCatalogTableQuery(
    "sections",
    filters,
    input.joinedSectionIds,
  );
  const teacherName =
    locale === "en-us"
      ? Prisma.sql`coalesce(nullif(instructor."nameEn",''), instructor."nameCn")`
      : Prisma.sql`instructor."nameCn"`;
  const key = teacher ? Prisma.sql`instructor.id` : Prisma.sql`"m"."jwId"`;
  const label = teacher ? teacherName : Prisma.sql`"m"."nameCn"`;
  const join = teacher
    ? Prisma.sql`
    LEFT JOIN "_SectionTeachers" teaching ON teaching."A" = "s".id
    LEFT JOIN "Teacher" instructor ON instructor.id = teaching."B"
  `
    : Prisma.empty;
  const order = teacher
    ? Prisma.sql`name ASC NULLS LAST, key`
    : Prisma.sql`key DESC NULLS LAST`;
  const rows = await prisma.$queryRaw<GroupRow[]>(Prisma.sql`
    WITH matches AS MATERIALIZED (
      SELECT "s".id, ${key} AS key, ${label} AS name,
             row_number() OVER (PARTITION BY ${key} ORDER BY ${orderBy}) AS position
      FROM ${from} ${join} WHERE ${where}
    ), groups AS (
      SELECT key, name, count(*)::int AS count,
             array_agg(id ORDER BY position) FILTER (WHERE position <= ${GROUP_PREVIEW}) AS ids
      FROM matches GROUP BY key, name
    ), page AS (
      SELECT *, count(*) OVER ()::int AS total,
             (SELECT count(DISTINCT id)::int FROM matches) AS sections
      FROM groups ORDER BY ${order} LIMIT ${GROUPS_PER_PAGE}
      OFFSET LEAST(${(pagination.page - 1) * GROUPS_PER_PAGE},
        (SELECT greatest(count(*) - 1, 0) / ${GROUPS_PER_PAGE} * ${GROUPS_PER_PAGE} FROM groups))
    )
    SELECT page.key, page.name, page.count, page.total, page.sections, ${sectionSummaryColumns}
    FROM page ${sectionSummaryRelations}
    ORDER BY ${order}, selected.position
  `);
  type Summary = ReturnType<typeof toSectionSummaryDto>;
  const byId = new Map<number, Summary>();
  const byGroup = new Map<
    number | null,
    Pick<GroupRow, "key" | "name" | "count"> & { rows: Summary[] }
  >();
  for (const row of rows) {
    const { key, name, count } = row;
    const section = byId.get(row.id) ?? toSectionSummaryDto(row, locale);
    byId.set(row.id, section);
    const group = byGroup.get(key) ?? { key, name, count, rows: [] };
    group.rows.push(section);
    byGroup.set(key, group);
  }
  const groups = [...byGroup.values()];
  const sections = [...byId.values()].sort((a, b) => a.id - b.id);
  return {
    ...buildPaginatedResponse(
      sections,
      pagination.page,
      GROUPS_PER_PAGE,
      rows[0]?.total ?? 0,
    ),
    grouped: { groupBy, groups, sectionCount: rows[0]?.sections ?? 0 },
  };
}

export async function directorySections(input: DirectoryInput) {
  const { list, noSemester } = input.filters;
  const groupBy =
    input.filters.groupBy ?? (list === "joined" ? "semester" : undefined);
  if (groupBy === "teacher" || groupBy === "semester")
    return groupSections(input, groupBy);
  const page =
    list || noSemester
      ? await readSectionSummaryPage(input)
      : await listSectionTableSummaries(input);
  return { ...page, grouped: null };
}

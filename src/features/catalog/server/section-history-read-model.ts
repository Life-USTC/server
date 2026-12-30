import { paginatedSectionHistoryResponseSchema } from "@/features/catalog/lib/section-history-response-schemas";
import { Prisma } from "@/generated/prisma/client";
import type { AppLocale } from "@/i18n/config";
import { prisma } from "@/lib/db/prisma";
import { buildSqlPageResponse, type PageRow } from "@/lib/db/sql-page";
import { normalizePagination } from "@/lib/pagination";
import { toShanghaiIsoString } from "@/lib/time/serialize-date-output";
import {
  type SectionSummaryRecord,
  toSectionSummaryDto,
} from "./academic-summary-dto-mappers";
import { orderedCatalogIdsSql } from "./catalog-aggregate-read";
import { cachedCatalogListRead } from "./catalog-list-cache";
import {
  sectionSummaryColumns,
  sectionSummaryRelations,
} from "./section-summary-read-model";

export type SectionHistoryScope =
  { kind: "course"; jwId: number } | { kind: "teacher"; id: number };

export async function listSectionHistory(input: {
  scope: SectionHistoryScope;
  locale: AppLocale;
  pagination: { page: number; pageSize: number };
}) {
  const { scope, locale, pagination } = input;
  return cachedCatalogListRead({
    filters: scope,
    kind: "sections",
    locale,
    pagination,
    shape: "scoped-history-v2",
    load: async () => {
      const parent =
        scope.kind === "course"
          ? Prisma.sql`SELECT id FROM "Course" WHERE "jwId" = ${scope.jwId}`
          : Prisma.sql`SELECT id FROM "Teacher" WHERE id = ${scope.id}`;
      const where =
        scope.kind === "course"
          ? Prisma.sql`s."courseId" = (SELECT id FROM parent)`
          : Prisma.sql`EXISTS (
            SELECT 1 FROM "_SectionTeachers" membership
            WHERE membership."A" = s.id AND membership."B" = (SELECT id FROM parent)
          )`;
      // Upstream term IDs only break equal-date ties. Keep undated terms last.
      const page = normalizePagination(pagination);
      const selection = orderedCatalogIdsSql(
        {
          id: Prisma.sql`s.id`,
          from: Prisma.sql`"Section" s LEFT JOIN "Semester" m ON m.id = s."semesterId"`,
          where,
          orderBy: Prisma.sql`m."startDate" DESC NULLS LAST, m."jwId" DESC, s."jwId" ASC`,
        },
        page,
      );
      const rows = await prisma.$queryRaw<
        PageRow<SectionSummaryRecord & { retiredAt: Date | null }>[]
      >`
        WITH parent AS MATERIALIZED (${parent})
        SELECT page.total, ${sectionSummaryColumns}, s."retiredAt"
        FROM parent CROSS JOIN (${selection}) page
        ${sectionSummaryRelations}
        ORDER BY selected.position
      `;
      if (!rows.length) return null;
      return paginatedSectionHistoryResponseSchema.parse(
        buildSqlPageResponse(rows, "id", page, (section) => ({
          ...toSectionSummaryDto(section, locale),
          retiredAt: section.retiredAt
            ? toShanghaiIsoString(section.retiredAt)
            : null,
        })),
      );
    },
  });
}

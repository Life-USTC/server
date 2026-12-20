import { serializeExamIdentity } from "@/features/catalog/server/exam-identity";
import {
  type Exam,
  type ExamBatch,
  type ExamRoom,
  Prisma,
} from "@/generated/prisma/client";
import { type AppLocale, DEFAULT_LOCALE } from "@/i18n/config";
import { withUserDbContext } from "@/lib/db/prisma";
import { countedPageSql, type PageRow, type RowRange } from "@/lib/db/sql-page";
import { toLocalizedNameDto } from "@/lib/localized-name";
import { buildPaginatedResponse, normalizePagination } from "@/lib/pagination";
import { formatShanghaiDate } from "@/lib/time/shanghai-format";
import { activeSubscribedSectionsSql } from "./subscription-memberships";
import {
  pageSectionsSql,
  type RawSection,
  restoreSection,
} from "./subscription-section-display";

type ExamRow = Exam & {
  examBatch: ExamBatch | null;
  examRooms: ExamRoom[];
  section: RawSection;
};
type Filters = {
  locale?: AppLocale;
  dateFrom?: Date;
  dateTo?: Date;
  includeDateUnknown?: boolean;
  semesterId?: number;
};

async function readExams(
  userId: string,
  {
    locale = DEFAULT_LOCALE,
    dateFrom,
    dateTo,
    includeDateUnknown = true,
    semesterId,
  }: Filters,
  range: RowRange,
) {
  const dates = [];
  if (dateFrom)
    dates.push(
      Prisma.sql`e."examDate" >= ${formatShanghaiDate(dateFrom)}::date`,
    );
  if (dateTo)
    dates.push(Prisma.sql`e."examDate" <= ${formatShanghaiDate(dateTo)}::date`);
  const dateFilter = dates.length
    ? Prisma.sql`AND (${Prisma.join(dates, " AND ")}
        ${includeDateUnknown ? Prisma.sql`OR e."examDate" IS NULL` : Prisma.empty})`
    : includeDateUnknown
      ? Prisma.empty
      : Prisma.sql`AND e."examDate" IS NOT NULL`;

  const eligible = Prisma.sql`
    SELECT e.id, e."sectionId", e."examDate", e."startTime", e."jwId"
    FROM "Exam" e
    WHERE e."sectionId" IN (${activeSubscribedSectionsSql(userId, semesterId)}) ${dateFilter}
  `;
  const orderBy = Prisma.sql`p."examDate", p."startTime", p."jwId"`;
  const selected = countedPageSql(eligible, orderBy, range);
  const rows = await withUserDbContext(
    userId,
    (tx) =>
      tx.$queryRaw<PageRow<ExamRow>[]>`
      ${selected},
      sections AS MATERIALIZED (${pageSectionsSql})
      SELECT page_total.total, e.*, s.section, to_jsonb(batch) AS "examBatch",
        COALESCE((
          SELECT jsonb_agg(r ORDER BY r.id) FROM "ExamRoom" r WHERE r."examId"=p.id
        ), '[]'::jsonb) AS "examRooms"
      FROM page_total
      LEFT JOIN page_rows p ON true
      LEFT JOIN "Exam" e ON e.id=p.id
      LEFT JOIN sections s ON s.id=p."sectionId"
      LEFT JOIN "ExamBatch" batch ON batch.id=e."examBatchId"
      ORDER BY ${orderBy}
    `,
  );
  const data = rows.flatMap((row) => {
    if (row.id === null) return [];
    const { total: _, examBatch, section, ...exam } = row;
    return [
      {
        ...serializeExamIdentity(exam),
        examBatch: examBatch && {
          ...examBatch,
          ...toLocalizedNameDto(examBatch, locale),
        },
        section: restoreSection(section, locale),
      },
    ];
  });
  return { data, total: Number(rows[0].total) };
}

export async function listSubscribedExams(
  userId: string,
  options: Filters & { limit: number },
) {
  return (await readExams(userId, options, { limit: options.limit })).data;
}

export async function listSubscribedExamPage(
  userId: string,
  options: Filters & { pagination: { page: number; pageSize: number } },
) {
  const page = normalizePagination(options.pagination);
  const { data, total } = await readExams(userId, options, page);
  return buildPaginatedResponse(data, page.page, page.pageSize, total);
}

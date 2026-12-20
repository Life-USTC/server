import { Prisma } from "@/generated/prisma/client";
import { getViewerContext } from "@/lib/auth/viewer-context";
import { prisma } from "@/lib/db/prisma";
import { countedPageSql, type PageRow } from "@/lib/db/sql-page";
import { buildPaginatedResponse, normalizePagination } from "@/lib/pagination";
import {
  homeworkDescriptionJoin,
  homeworkDetailsSql,
  type RawDetails,
  restoreHomeworkDetails,
} from "./homework-details";
import {
  type HomeworkRow,
  homeworkFields,
  homeworkItemResponse,
  homeworkOrder,
  homeworkViewerSql,
  readHomeworkRows,
} from "./homework-viewer-query";

type SectionHomeworkListInput = {
  includeDeleted?: boolean;
  sectionIds: readonly number[];
  userId?: string | null;
};

type HomeworkSectionReferencesInput = {
  sectionId?: number | null;
  sectionIds?: readonly number[];
  sectionJwId?: number | null;
};

type HomeworkSectionReferencesError = "invalid" | "not_found";

export async function resolveHomeworkSectionIds({
  sectionId,
  sectionIds,
  sectionJwId,
}: HomeworkSectionReferencesInput): Promise<
  | { ok: true; sectionIds: number[] }
  | { ok: false; error: HomeworkSectionReferencesError }
> {
  const resolvedSectionIds = [...(sectionIds ?? [])];
  if (sectionId != null) {
    resolvedSectionIds.push(sectionId);
  }

  if (sectionJwId != null) {
    const section = await prisma.section.findUnique({
      where: { jwId: sectionJwId },
      select: { id: true },
    });
    if (!section) {
      return { ok: false, error: "not_found" };
    }
    resolvedSectionIds.push(section.id);
  }

  return resolvedSectionIds.length > 0
    ? { ok: true, sectionIds: resolvedSectionIds }
    : { ok: false, error: "invalid" };
}

type ListRow = HomeworkRow & {
  content: string | null;
  focused: RawDetails | null;
};

// REST and MCP only need scalar rows. The section viewer also reads Markdown
// previews and the focused homework's editors without a second detail request.
async function readSectionHomeworks(
  { includeDeleted, sectionIds, userId }: SectionHomeworkListInput,
  {
    page,
    previews,
    focusedHomeworkId,
  }: {
    page?: ReturnType<typeof normalizePagination>;
    previews?: boolean;
    focusedHomeworkId?: string | null;
  } = {},
) {
  const eligible = Prisma.sql`
    SELECT h.id,h."submissionDueAt",h."createdAt" FROM "Homework" h
    WHERE h."sectionId" = ANY(${[...sectionIds]}::integer[])
    ${includeDeleted ? Prisma.empty : Prisma.sql`AND h."deletedAt" IS NULL`}
  `;
  const viewer = homeworkViewerSql(
    userId,
    sectionIds.length === 1 ? sectionIds[0] : undefined,
  );
  const focused =
    previews && focusedHomeworkId
      ? Prisma.sql`CASE WHEN h.id=${focusedHomeworkId} THEN ${homeworkDetailsSql} END`
      : Prisma.sql`NULL::jsonb`;
  const rows = await readHomeworkRows<
    PageRow<ListRow> & Pick<HomeworkRow, "subscriptionKind">
  >(
    userId,
    Prisma.sql`
    ${countedPageSql(eligible, homeworkOrder, page ?? "all")}
    SELECT page_total.total, ${homeworkFields}, ${viewer.fields},
      ${previews ? Prisma.sql`d.content` : Prisma.sql`NULL::text`} AS content,
      ${focused} AS focused
    FROM page_total
    LEFT JOIN page_rows p ON true
    LEFT JOIN "Homework" h ON h.id=p.id
    ${viewer.joins}
    ${previews ? homeworkDescriptionJoin : Prisma.empty}
    ORDER BY ${homeworkOrder}
  `,
  );
  const data = rows.flatMap((row) => {
    if (row.id === null) return [];
    const { total: _, content, focused, ...homework } = row;
    return [
      {
        item: homeworkItemResponse(homework),
        content,
        focused: focused && restoreHomeworkDetails(focused),
      },
    ];
  });
  return {
    data,
    total: Number(rows[0].total),
    subscriptionKind: rows[0].subscriptionKind,
  };
}

export async function listSectionHomeworkItems(
  input: SectionHomeworkListInput,
) {
  const { data } = await readSectionHomeworks(input);
  return data.map(({ item }) => item);
}

export async function listSectionHomeworks(input: {
  sectionId: number;
  userId: string | null;
  focusedHomeworkId?: string | null;
}) {
  const [viewer, { data, subscriptionKind }] = await Promise.all([
    getViewerContext({ includeAdmin: true, userId: input.userId ?? null }),
    readSectionHomeworks(
      { userId: input.userId, sectionIds: [input.sectionId] },
      { previews: true, focusedHomeworkId: input.focusedHomeworkId },
    ),
  ]);
  return { viewer, homeworks: data, subscriptionKind };
}

export async function listSectionHomeworkPageWithViewer(
  input: SectionHomeworkListInput & {
    pagination: { page: number; pageSize: number };
  },
) {
  const page = normalizePagination(input.pagination);
  const [viewer, { data, total }] = await Promise.all([
    getViewerContext({ includeAdmin: true, userId: input.userId ?? null }),
    readSectionHomeworks(input, { page }),
  ]);
  return {
    ...buildPaginatedResponse(
      data.map(({ item }) => item),
      page.page,
      page.pageSize,
      total,
    ),
    viewer,
  };
}

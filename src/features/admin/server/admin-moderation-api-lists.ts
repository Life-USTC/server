import type { AdminCommentStatusFilter } from "@/features/admin/lib/admin-moderation-filters";
import type {
  Comment,
  Homework,
  Prisma,
  Section,
  User,
  YoungEvent,
} from "@/generated/prisma/client";
import { prisma, withUserDbReadSnapshot } from "@/lib/db/prisma";
import { countedPageSql, type PageRow } from "@/lib/db/sql-page";
import { readModerationComments } from "./admin-comment-identity-read";
import type { adminDescriptionInclude } from "./admin-description-projection";
import {
  type DescriptionFilters,
  eligibleComments,
  eligibleDescriptions,
  eligibleHomeworks,
  type HomeworkFilters,
} from "./admin-moderation-api-filters";
import {
  moderationDescriptionOrder,
  moderationHomeworkOrder,
  newestFirst,
} from "./admin-moderation-order";
import {
  commentProjection,
  descriptionProjection,
  homeworkProjection,
} from "./admin-moderation-target-sql";

type Page = { pageSize: number; skip: number };
type DescriptionItem = Prisma.DescriptionGetPayload<{
  include: typeof adminDescriptionInclude;
}>;
type SectionWithCourse = NonNullable<DescriptionItem["section"]>;
type CommentItem = Comment &
  Pick<DescriptionItem, "course" | "section" | "teacher"> & {
    user: Pick<User, "name"> | null;
    homework:
      | (Pick<Homework, "id" | "title"> & {
          section: Pick<Section, "jwId" | "code">;
        })
      | null;
    sectionTeacher: {
      section: SectionWithCourse;
      teacher: Pick<NonNullable<DescriptionItem["teacher"]>, "nameCn">;
    } | null;
    youngEvent: Pick<YoungEvent, "id" | "name" | "youngId"> | null;
  };
type HomeworkItem = Homework & {
  section: SectionWithCourse & Pick<Section, "id">;
  createdBy: DescriptionItem["lastEditedBy"];
  updatedBy: DescriptionItem["lastEditedBy"];
  deletedBy: DescriptionItem["lastEditedBy"];
};

// Only the eligible keys participate in the count and page sort. The final
// joins are at most one-to-one and preserve the total even past the last page.
async function moderationPage<T extends { id: string }>(
  db: Pick<Prisma.TransactionClient, "$queryRaw">,
  page: Page,
  {
    eligible,
    order,
    fields,
    joins,
  }: {
    eligible: Prisma.Sql;
    order: Prisma.Sql;
    fields: Prisma.Sql;
    joins: Prisma.Sql;
  },
) {
  const rows = await db.$queryRaw<PageRow<T>[]>`
    ${countedPageSql(eligible, order, page)}
    SELECT page_total.total, ${fields}
    FROM page_total
    LEFT JOIN page_rows p ON true
    ${joins}
    ORDER BY ${order}
  `;
  const data = [];
  for (const row of rows) {
    if (row.id === null) continue;
    const { total: _, ...item } = row;
    data.push(item);
  }
  return { data, total: Number(rows[0].total) };
}

export function listAdminModerationComments(
  input: Page & { adminUserId: string; status: AdminCommentStatusFilter },
) {
  return withUserDbReadSnapshot(input.adminUserId, (tx) =>
    readModerationComments(tx, input.adminUserId, "rest", () =>
      moderationPage<CommentItem>(tx, input, {
        eligible: eligibleComments(input.status),
        order: newestFirst.sql,
        ...commentProjection,
      }),
    ),
  );
}

export function listAdminModerationDescriptions(
  input: Page & DescriptionFilters,
) {
  return moderationPage<DescriptionItem>(prisma, input, {
    eligible: eligibleDescriptions(input),
    order: moderationDescriptionOrder.sql,
    ...descriptionProjection,
  });
}

export function listAdminModerationHomeworks(input: Page & HomeworkFilters) {
  return moderationPage<HomeworkItem>(prisma, input, {
    eligible: eligibleHomeworks(input),
    order: moderationHomeworkOrder.sql,
    ...homeworkProjection,
  });
}

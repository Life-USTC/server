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
import { countedPageSql, mapSqlPage, type PageRow } from "@/lib/db/sql-page";
import { readModerationComments } from "./admin-comment-identity-read";
import type { adminDescriptionInclude } from "./admin-description-projection";
import {
  eligibleComments,
  eligibleDescriptions,
  eligibleHomeworks,
} from "./admin-moderation-filters-sql";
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
type Filters = Record<string, string>;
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
  page: Page | { limit: number },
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
  return mapSqlPage(rows, "id", (row) => row);
}

export function listAdminModerationComments(
  input: Page & { adminUserId: string; status: AdminCommentStatusFilter },
) {
  return withUserDbReadSnapshot(input.adminUserId, (tx) =>
    readModerationComments(tx, input.adminUserId, "rest", () =>
      moderationPage<CommentItem>(tx, input, {
        eligible: eligibleComments({ status: input.status }),
        order: newestFirst.sql,
        ...commentProjection(false),
      }),
    ),
  );
}

export function listAdminModerationDescriptions(
  input: Page & { search: string; hasContent: string; targetType: string },
) {
  return moderationPage<DescriptionItem>(prisma, input, {
    eligible: eligibleDescriptions(
      {
        search: input.search,
        descriptionContent: input.hasContent,
        descriptionTarget: input.targetType,
      },
      false,
    ),
    order: moderationDescriptionOrder.sql,
    ...descriptionProjection(false),
  });
}

export function listAdminModerationHomeworks(
  input: Page & { search: string; status: string },
) {
  return moderationPage<HomeworkItem>(prisma, input, {
    eligible: eligibleHomeworks({ search: input.search, status: input.status }),
    order: moderationHomeworkOrder.sql,
    ...homeworkProjection(false),
  });
}

type SlimSection = Pick<Section, "jwId" | "code"> & {
  course: Pick<NonNullable<DescriptionItem["course"]>, "nameCn">;
};
type WebActor = Pick<User, "id" | "name" | "username"> | null;
type WebTargets = Pick<DescriptionItem, "course" | "teacher"> & {
  section: SlimSection | null;
  homework: {
    id: string;
    title: string;
    section: Pick<Section, "jwId">;
  } | null;
};
type WebComment = WebTargets &
  Pick<
    Comment,
    | "id"
    | "body"
    | "status"
    | "isAnonymous"
    | "authorName"
    | "moderationNote"
    | "createdAt"
    | "userId"
  > & {
    sectionTeacher: {
      section: SlimSection;
      teacher: Pick<NonNullable<DescriptionItem["teacher"]>, "nameCn">;
    } | null;
    user: WebActor;
  };
type WebDescription = WebTargets &
  Pick<DescriptionItem, "id" | "content" | "updatedAt" | "lastEditedAt"> & {
    lastEditedBy: WebActor;
  };
type WebHomework = Pick<
  Homework,
  "id" | "title" | "createdAt" | "deletedAt" | "submissionDueAt"
> & {
  section: SectionWithCourse;
  createdBy: WebActor;
  deletedBy: WebActor;
};

export async function listWebModerationComments(
  tx: Prisma.TransactionClient,
  adminUserId: string,
  filters: Filters,
) {
  return readModerationComments(
    tx,
    adminUserId,
    "web",
    async () =>
      (
        await moderationPage<WebComment>(
          tx,
          { limit: 50 },
          {
            eligible: eligibleComments(filters),
            order: newestFirst.sql,
            ...commentProjection(true),
          },
        )
      ).data,
  );
}

export async function listWebModerationDescriptions(
  tx: Prisma.TransactionClient,
  filters: Filters,
) {
  return (
    await moderationPage<WebDescription>(
      tx,
      { limit: 200 },
      {
        eligible: eligibleDescriptions(filters, true),
        order: moderationDescriptionOrder.sql,
        ...descriptionProjection(true),
      },
    )
  ).data;
}

export async function listWebModerationHomeworks(
  tx: Prisma.TransactionClient,
  filters: Filters,
) {
  return (
    await moderationPage<WebHomework>(
      tx,
      { limit: 50 },
      {
        eligible: eligibleHomeworks(filters),
        order: moderationHomeworkOrder.sql,
        ...homeworkProjection(true),
      },
    )
  ).data;
}

import { completionRequiredForSubscriptionKind } from "@/features/homeworks/lib/homework-completion-state";
import { type Homework, Prisma } from "@/generated/prisma/client";
import { type AppLocale, DEFAULT_LOCALE } from "@/i18n/config";
import { withUserDbContext } from "@/lib/db/prisma";
import { toLocalizedNameDto } from "@/lib/localized-name";
import {
  homeworkOrder,
  subscribedHomeworksSql,
} from "./subscription-homework-query";
import type { UserSubscriptionKindsSnapshot } from "./subscription-memberships";

type Assignment = Pick<
  Homework,
  | "id"
  | "sectionId"
  | "title"
  | "publishedAt"
  | "submissionStartAt"
  | "submissionDueAt"
  | "isMajor"
  | "requiresTeam"
  | "createdAt"
> & {
  subscriptionKind: string;
  completedAt: Date | null;
  content: string | null;
  jwId: number;
  code: string;
  nameCn: string;
  nameEn: string | null;
  semesterName: string | null;
};

// History includes real completions. In a pending list the database has
// already excluded them, so do not load the same completion records again.
export async function listWorkspaceAssignments(
  subscriptionKinds: UserSubscriptionKindsSnapshot,
  {
    sectionIds,
    pendingAt,
    locale = DEFAULT_LOCALE,
  }: {
    sectionIds?: readonly number[];
    pendingAt?: Date;
    locale?: AppLocale;
  },
) {
  if (!subscriptionKinds.kinds.size || sectionIds?.length === 0) return [];
  const { userId } = subscriptionKinds;
  const candidates = subscribedHomeworksSql(
    userId,
    pendingAt ? { completed: false, now: pendingAt } : {},
    { subscriptionKinds, sectionIds },
  );
  const rows = await withUserDbContext(
    userId,
    (tx) => tx.$queryRaw<Assignment[]>`
    SELECT p.id, p."sectionId", p."createdAt", p."submissionDueAt", p."subscriptionKind",
           h.title, h."isMajor", h."requiresTeam", h."publishedAt", h."submissionStartAt",
           d.content, s."jwId", s.code, c."nameCn", c."nameEn", term."nameCn" AS "semesterName",
           ${pendingAt ? Prisma.sql`NULL::timestamp` : Prisma.sql`done."completedAt"`} AS "completedAt"
    FROM (${candidates}) p
    JOIN "Homework" h ON h.id=p.id
    JOIN "Section" s ON s.id=p."sectionId"
    JOIN "Course" c ON c.id=s."courseId"
    LEFT JOIN "Semester" term ON term.id=s."semesterId"
    LEFT JOIN "Description" d ON d."homeworkId"=p.id
    ${pendingAt ? Prisma.empty : Prisma.sql`LEFT JOIN "HomeworkCompletion" done ON done."homeworkId"=p.id AND done."userId"=${userId}`}
    ORDER BY ${homeworkOrder}
  `,
  );
  return rows.map(
    ({
      subscriptionKind,
      completedAt,
      content,
      jwId,
      code,
      nameCn,
      nameEn,
      semesterName,
      ...homework
    }) => ({
      ...homework,
      completionRequired:
        completionRequiredForSubscriptionKind(subscriptionKind),
      homeworkCompletions: completedAt ? [{ completedAt }] : [],
      description: content === null ? null : { content },
      section: {
        jwId,
        code,
        course: toLocalizedNameDto({ nameCn, nameEn }, locale),
        semesterName,
      },
    }),
  );
}

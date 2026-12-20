import type * as z from "zod";
import type { AdminCommentStatusFilter } from "@/features/admin/lib/admin-moderation-filters";
import { Prisma } from "@/generated/prisma/client";
import type {
  adminDescriptionsQuerySchema,
  adminHomeworksQuerySchema,
} from "@/lib/api/schemas/admin-query-schemas";
import { activeSuspensionSql } from "@/lib/auth/active-suspension";
import { containsSql } from "@/lib/db/sql-table-filter";
import { targetJoins } from "./admin-moderation-target-sql";

export type DescriptionFilters = Required<
  Pick<
    z.infer<typeof adminDescriptionsQuerySchema>,
    "search" | "hasContent" | "targetType"
  >
>;
export type HomeworkFilters = Required<
  Pick<z.infer<typeof adminHomeworksQuerySchema>, "search" | "status">
>;

function where(conditions: Prisma.Sql[]) {
  return conditions.length
    ? Prisma.sql`WHERE ${Prisma.join(conditions, " AND ")}`
    : Prisma.empty;
}

function courseMatches(search: string) {
  return Prisma.sql`(${containsSql(Prisma.sql`c.code`, search)} OR ${containsSql(Prisma.sql`c."nameCn"`, search)})`;
}

export function eligibleComments(status: AdminCommentStatusFilter) {
  const conditions: Prisma.Sql[] = [];
  if (status === "suspended") {
    conditions.push(Prisma.sql`EXISTS (
      SELECT 1 FROM "UserSuspension" s
      WHERE s."userId" = m."userId" AND ${activeSuspensionSql}
    )`);
  } else if (status !== "all") {
    conditions.push(Prisma.sql`m.status = ${status}::"CommentStatus"`);
  }
  return Prisma.sql`
    SELECT m.id, m."createdAt" FROM "Comment" m
    ${where(conditions)}
  `;
}

export function eligibleHomeworks({ search, status }: HomeworkFilters) {
  const conditions: Prisma.Sql[] = [];
  if (status === "active") conditions.push(Prisma.sql`h."deletedAt" IS NULL`);
  if (status === "deleted")
    conditions.push(Prisma.sql`h."deletedAt" IS NOT NULL`);
  if (search) {
    conditions.push(Prisma.sql`(
      ${containsSql(Prisma.sql`h.title`, search)}
      OR ${containsSql(Prisma.sql`sec.code`, search)}
      OR ${courseMatches(search)}
    )`);
  }
  return Prisma.sql`
    SELECT h.id, h."deletedAt", h."createdAt" FROM "Homework" h
    ${
      search
        ? Prisma.sql`JOIN "Section" sec ON sec.id = h."sectionId"
        JOIN "Course" c ON c.id = sec."courseId"`
        : Prisma.empty
    }
    ${where(conditions)}
  `;
}

export function eligibleDescriptions({
  search,
  hasContent,
  targetType,
}: DescriptionFilters) {
  const conditions: Prisma.Sql[] = [];
  if (hasContent === "empty") conditions.push(Prisma.sql`item.content = ''`);
  if (hasContent === "withContent")
    conditions.push(Prisma.sql`item.content <> ''`);
  if (targetType === "course")
    conditions.push(Prisma.sql`item."courseId" IS NOT NULL`);
  if (targetType === "section")
    conditions.push(Prisma.sql`item."sectionId" IS NOT NULL`);
  if (targetType === "teacher")
    conditions.push(Prisma.sql`item."teacherId" IS NOT NULL`);
  if (targetType === "homework")
    conditions.push(Prisma.sql`item."homeworkId" IS NOT NULL`);
  // Course code and name apply to course, section and homework targets.
  // Only a direct section target can match a section code.
  if (search) {
    conditions.push(Prisma.sql`(
      ${containsSql(Prisma.sql`item.content`, search)}
      OR ${courseMatches(search)}
      OR (item."sectionId" IS NOT NULL AND ${containsSql(Prisma.sql`sec.code`, search)})
      OR ${containsSql(Prisma.sql`t."nameCn"`, search)}
      OR ${containsSql(Prisma.sql`h.title`, search)}
    )`);
  }
  return Prisma.sql`
    SELECT item.id, item."lastEditedAt", item."updatedAt" FROM "Description" item
    ${search ? targetJoins("description") : Prisma.empty}
    ${where(conditions)}
  `;
}

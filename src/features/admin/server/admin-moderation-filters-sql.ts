import {
  ADMIN_COMMENT_STATUS_FILTERS,
  type AdminCommentStatusFilter,
} from "@/features/admin/lib/admin-moderation-filters";
import { Prisma } from "@/generated/prisma/client";
import { activeSuspensionSql } from "@/lib/auth/active-suspension";
import { containsSql, dateTableFilterSql } from "@/lib/db/sql-table-filter";
import { tableFilterChoices } from "@/lib/table-filter-query";
import { targetJoins } from "./admin-moderation-target-sql";

type Filters = Record<string, string>;
type Conditions = (Prisma.Sql | null)[];

function where(conditions: Conditions) {
  const terms = conditions.filter((value) => value !== null);
  return terms.length
    ? Prisma.sql`WHERE ${Prisma.join(terms, " AND ")}`
    : Prisma.empty;
}

function any(terms: Prisma.Sql[]) {
  return terms.length
    ? Prisma.sql`(${Prisma.join(terms, " OR ")})`
    : Prisma.sql`FALSE`;
}

function choices<const Value extends string>(
  raw: string | undefined,
  allowed: readonly Value[],
  condition: (value: Value) => Prisma.Sql,
  unfiltered: "all" | null = "all",
) {
  const values = tableFilterChoices(raw, allowed, unfiltered ?? undefined);
  return values ? any(values.map(condition)) : null;
}

function matchText(search: string, columns: Prisma.Sql[]) {
  return any(columns.map((column) => containsSql(column, search)));
}

function contains(search: string | undefined, ...columns: Prisma.Sql[]) {
  return search ? matchText(search, columns) : null;
}

const courseCode = Prisma.sql`c.code`;
const courseName = Prisma.sql`c."nameCn"`;
const sectionCode = Prisma.sql`sec.code`;
const actorColumns = [
  Prisma.sql`u.id`,
  Prisma.sql`u.name`,
  Prisma.sql`u.username`,
];

function targetMatches(search: string, mode: "column" | "rest" = "column") {
  // REST general description search also matches the course of a homework.
  const course = matchText(search, [courseCode, courseName]);
  const sectionColumns =
    mode === "rest" ? [sectionCode] : [sectionCode, courseName];
  return any([
    mode === "rest"
      ? course
      : Prisma.sql`(item."courseId" IS NOT NULL AND ${course})`,
    Prisma.sql`(item."sectionId" IS NOT NULL AND ${matchText(search, sectionColumns)})`,
    Prisma.sql`(item."teacherId" IS NOT NULL AND ${containsSql(Prisma.sql`t."nameCn"`, search)})`,
    containsSql(Prisma.sql`h.title`, search),
  ]);
}

function commentTargetMatches(search: string) {
  return any([
    targetMatches(search),
    Prisma.sql`(item."sectionTeacherId" IS NOT NULL AND ${contains(search, sectionCode, courseName, Prisma.sql`t."nameCn"`)})`,
  ]);
}

function commentStatus(status: AdminCommentStatusFilter) {
  return status === "suspended"
    ? Prisma.sql`EXISTS (
      SELECT 1 FROM "UserSuspension" s WHERE s."userId" = item."userId" AND ${activeSuspensionSql}
    )`
    : Prisma.sql`item.status = ${status}::"CommentStatus"`;
}

export function eligibleComments(filters: Filters) {
  const author = [Prisma.sql`item."authorName"`, ...actorColumns];
  const body = Prisma.sql`item.body`;
  return Prisma.sql`
    SELECT item.id, item."createdAt" FROM "Comment" item
    ${filters.search || filters.target ? targetJoins("comment") : Prisma.empty}
    ${filters.search || filters.author ? Prisma.sql`LEFT JOIN "User" u ON u.id = item."userId"` : Prisma.empty}
    ${where([
      choices(filters.status, ADMIN_COMMENT_STATUS_FILTERS, commentStatus),
      choices(
        filters.isAnonymous,
        ["true", "false"],
        (value) => Prisma.sql`item."isAnonymous" = ${value === "true"}`,
        null,
      ),
      filters.search
        ? any([
            matchText(filters.search, [Prisma.sql`item.id`, body, ...author]),
            commentTargetMatches(filters.search),
          ])
        : null,
      contains(filters.content, body),
      contains(filters.author, ...author),
      filters.target ? commentTargetMatches(filters.target) : null,
      contains(filters.note, Prisma.sql`item."moderationNote"`),
      dateTableFilterSql(Prisma.sql`item."createdAt"`, filters, "createdAt"),
    ])}
  `;
}

const descriptionTargets = {
  course: Prisma.sql`item."courseId" IS NOT NULL`,
  section: Prisma.sql`item."sectionId" IS NOT NULL`,
  teacher: Prisma.sql`item."teacherId" IS NOT NULL`,
  homework: Prisma.sql`item."homeworkId" IS NOT NULL`,
};

export function eligibleDescriptions(filters: Filters, web: boolean) {
  const { search } = filters;
  const content = Prisma.sql`item.content`;
  const general = search
    ? any([
        containsSql(content, search),
        targetMatches(search, web ? "column" : "rest"),
      ])
    : null;
  return Prisma.sql`
    SELECT item.id, item."lastEditedAt", item."updatedAt" FROM "Description" item
    ${search || filters.target ? targetJoins("description") : Prisma.empty}
    ${filters.author ? Prisma.sql`LEFT JOIN "User" u ON u.id = item."lastEditedById"` : Prisma.empty}
    ${where([
      general,
      choices(filters.descriptionContent, ["withContent", "empty"], (value) =>
        value === "empty"
          ? Prisma.sql`item.content = ''`
          : Prisma.sql`item.content <> ''`,
      ),
      choices(
        filters.descriptionTarget,
        ["course", "section", "teacher", "homework"],
        (value) => descriptionTargets[value],
      ),
      contains(filters.content, content),
      contains(filters.author, ...actorColumns),
      filters.target ? targetMatches(filters.target) : null,
      dateTableFilterSql(
        Prisma.sql`coalesce(item."lastEditedAt", item."updatedAt")`,
        filters,
        "editedAt",
      ),
    ])}
  `;
}

export function eligibleHomeworks(filters: Filters) {
  const title = Prisma.sql`h.title`;
  const targets = [sectionCode, courseCode, courseName];
  return Prisma.sql`
    SELECT h.id, h."deletedAt", h."createdAt" FROM "Homework" h
    ${
      filters.search || filters.target
        ? Prisma.sql`JOIN "Section" sec ON sec.id = h."sectionId" JOIN "Course" c ON c.id = sec."courseId"`
        : Prisma.empty
    }
    ${filters.author ? Prisma.sql`LEFT JOIN "User" u ON u.id = h."createdById"` : Prisma.empty}
    ${where([
      choices(filters.status, ["active", "deleted"], (value) =>
        value === "active"
          ? Prisma.sql`h."deletedAt" IS NULL`
          : Prisma.sql`h."deletedAt" IS NOT NULL`,
      ),
      contains(filters.search, title, ...targets),
      contains(filters.content, title),
      contains(filters.author, ...actorColumns),
      contains(filters.target, ...targets),
      dateTableFilterSql(Prisma.sql`h."createdAt"`, filters, "createdAt"),
      dateTableFilterSql(Prisma.sql`h."submissionDueAt"`, filters, "dueAt"),
    ])}
  `;
}

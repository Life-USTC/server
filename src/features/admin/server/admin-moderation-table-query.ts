import type { Prisma } from "@/generated/prisma/client";
import { ilike } from "@/lib/query-filter-helpers";
import {
  dateTableWhere,
  tableFilterChoices,
  tableFilterParams,
} from "@/lib/table-filter-query";
import { ADMIN_COMMENT_STATUS_FILTERS } from "../lib/admin-moderation-filters";
import {
  buildCommentWhere,
  buildDescriptionWhere,
  buildHomeworkWhere,
} from "./admin-moderation-page-filters";

type Filters = Record<string, string>;

function choiceConditions<const Choice extends string, Where>(
  raw: string | undefined,
  allowed: readonly Choice[],
  where: (value: Choice) => Where,
  unfiltered?: "all",
) {
  const choices = tableFilterChoices(raw, allowed, unfiltered);
  if (!choices) return [];
  // Prisma can drop an empty OR inside an AND. An empty ID set is explicit.
  return choices.length ? [{ OR: choices.map(where) }] : [{ id: { in: [] } }];
}

export function moderationTableFilters(url: URL) {
  return tableFilterParams(url, [
    "content",
    "author",
    "target",
    "createdAt",
    "createdAtOp",
    "createdAtMax",
    "editedAt",
    "editedAtOp",
    "editedAtMax",
    "dueAt",
    "dueAtOp",
    "dueAtMax",
    "reason",
    "expiresAt",
    "expiresAtOp",
    "expiresAtMax",
    "permanent",
    "isAnonymous",
    "note",
  ]);
}

function userWhere(value: string): Prisma.UserWhereInput {
  return {
    OR: [
      { id: ilike(value) },
      { name: ilike(value) },
      { username: ilike(value) },
    ],
  };
}

function targetWhere(value: string): Prisma.DescriptionWhereInput {
  return {
    OR: [
      { course: { OR: [{ code: ilike(value) }, { nameCn: ilike(value) }] } },
      {
        section: {
          OR: [{ code: ilike(value) }, { course: { nameCn: ilike(value) } }],
        },
      },
      { teacher: { nameCn: ilike(value) } },
      { homework: { title: ilike(value) } },
    ],
  };
}

function commentTargetWhere(value: string): Prisma.CommentWhereInput {
  const target = targetWhere(value);
  return {
    OR: [
      ...(target.OR as Prisma.CommentWhereInput[]),
      {
        sectionTeacher: {
          OR: [
            { section: { code: ilike(value) } },
            { section: { course: { nameCn: ilike(value) } } },
            { teacher: { nameCn: ilike(value) } },
          ],
        },
      },
    ],
  };
}

export function moderationCommentWhere(
  filters: Filters,
): Prisma.CommentWhereInput {
  const conditions: Prisma.CommentWhereInput[] = [
    ...choiceConditions(
      filters.status,
      ADMIN_COMMENT_STATUS_FILTERS,
      buildCommentWhere,
      "all",
    ),
    ...choiceConditions(filters.isAnonymous, ["true", "false"], (value) => ({
      isAnonymous: value === "true",
    })),
  ];
  if (filters.search)
    conditions.push({
      OR: [
        { id: ilike(filters.search) },
        { body: ilike(filters.search) },
        { authorName: ilike(filters.search) },
        { user: userWhere(filters.search) },
        commentTargetWhere(filters.search),
      ],
    });
  if (filters.content) conditions.push({ body: ilike(filters.content) });
  if (filters.author)
    conditions.push({
      OR: [
        { authorName: ilike(filters.author) },
        { user: userWhere(filters.author) },
      ],
    });
  if (filters.target) conditions.push(commentTargetWhere(filters.target));
  if (filters.note) conditions.push({ moderationNote: ilike(filters.note) });
  if (filters.createdAt)
    conditions.push(
      dateTableWhere(filters, "createdAt", (createdAt) => ({ createdAt })),
    );
  return conditions.length ? { AND: conditions } : {};
}

export function moderationDescriptionWhere(
  filters: Filters,
): Prisma.DescriptionWhereInput {
  const conditions: Prisma.DescriptionWhereInput[] = [
    buildDescriptionWhere(filters.search, "all", "all"),
    ...choiceConditions(
      filters.descriptionContent,
      ["withContent", "empty"],
      (value) => buildDescriptionWhere("", value, "all"),
      "all",
    ),
    ...choiceConditions(
      filters.descriptionTarget,
      ["course", "section", "teacher", "homework"],
      (value) => buildDescriptionWhere("", "all", value),
      "all",
    ),
  ];
  if (filters.content) conditions.push({ content: ilike(filters.content) });
  if (filters.author)
    conditions.push({ lastEditedBy: userWhere(filters.author) });
  if (filters.target) conditions.push(targetWhere(filters.target));
  if (filters.editedAt)
    conditions.push(
      dateTableWhere(filters, "editedAt", (range) => ({
        OR: [{ lastEditedAt: range }, { lastEditedAt: null, updatedAt: range }],
      })),
    );
  return { AND: conditions };
}

export function moderationHomeworkWhere(
  filters: Filters,
): Prisma.HomeworkWhereInput {
  const conditions: Prisma.HomeworkWhereInput[] = [
    buildHomeworkWhere(filters.search),
    ...choiceConditions(
      filters.status,
      ["active", "deleted"],
      (value) => ({
        deletedAt: value === "active" ? null : { not: null },
      }),
      "all",
    ),
  ];
  if (filters.content) conditions.push({ title: ilike(filters.content) });
  if (filters.author) conditions.push({ createdBy: userWhere(filters.author) });
  if (filters.target)
    conditions.push({
      section: {
        OR: [
          { code: ilike(filters.target) },
          { course: { code: ilike(filters.target) } },
          { course: { nameCn: ilike(filters.target) } },
        ],
      },
    });
  if (filters.createdAt)
    conditions.push(
      dateTableWhere(filters, "createdAt", (createdAt) => ({ createdAt })),
    );
  if (filters.dueAt)
    conditions.push(
      dateTableWhere(filters, "dueAt", (submissionDueAt) => ({
        submissionDueAt,
      })),
    );
  return { AND: conditions };
}

export function moderationSuspensionWhere(
  filters: Filters,
): Prisma.UserSuspensionWhereInput {
  const conditions: Prisma.UserSuspensionWhereInput[] = [
    ...choiceConditions(
      filters.status,
      ["active", "lifted"],
      (value) => ({
        liftedAt: value === "active" ? null : { not: null },
      }),
      "all",
    ),
    ...choiceConditions(filters.permanent, ["true", "false"], (value) => ({
      expiresAt: value === "true" ? null : { not: null },
    })),
  ];
  if (filters.search)
    conditions.push({
      OR: [
        { user: userWhere(filters.search) },
        { reason: ilike(filters.search) },
        { note: ilike(filters.search) },
      ],
    });
  if (filters.author) conditions.push({ user: userWhere(filters.author) });
  if (filters.reason) conditions.push({ reason: ilike(filters.reason) });
  if (filters.note) conditions.push({ note: ilike(filters.note) });
  if (filters.createdAt)
    conditions.push(
      dateTableWhere(filters, "createdAt", (createdAt) => ({ createdAt })),
    );
  if (filters.expiresAt)
    conditions.push(
      dateTableWhere(filters, "expiresAt", (expiresAt) => ({ expiresAt })),
    );
  return conditions.length ? { AND: conditions } : {};
}

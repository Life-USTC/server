import type { Prisma } from "@/generated/prisma/client";
import { ilike } from "@/lib/query-filter-helpers";
import {
  dateTableWhere,
  tableFilterChoices,
  tableFilterParams,
} from "@/lib/table-filter-query";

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

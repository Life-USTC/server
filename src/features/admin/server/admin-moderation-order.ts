import { Prisma } from "@/generated/prisma/client";

const columns = {
  id: Prisma.sql`p.id`,
  createdAt: Prisma.sql`p."createdAt"`,
  updatedAt: Prisma.sql`p."updatedAt"`,
  deletedAt: Prisma.sql`p."deletedAt"`,
  lastEditedAt: Prisma.sql`p."lastEditedAt"`,
};

// Keep the same descending keys (including PostgreSQL's NULLS FIRST) in
// the Prisma Web queues and the paged REST projections. ID breaks ties.
function descending<const T extends keyof typeof columns>(...keys: T[]) {
  return {
    prisma: keys.map((key) => ({ [key]: "desc" as const })),
    sql: Prisma.join(
      keys.map((key) => Prisma.sql`${columns[key]} DESC`),
      ", ",
    ),
  };
}

export const newestFirst = descending("createdAt", "id");
export const moderationHomeworkOrder = descending(
  "deletedAt",
  "createdAt",
  "id",
);
export const moderationDescriptionOrder = descending(
  "lastEditedAt",
  "updatedAt",
  "id",
);

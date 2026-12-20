import { type Description, Prisma, type User } from "@/generated/prisma/client";
import { type DbDateFields, utcTimestamp } from "@/lib/db/sql-json-dates";

type Editor = Pick<User, "id" | "name" | "username" | "image">;
export type RawDetails = {
  description?: DbDateFields<
    Description,
    "createdAt" | "updatedAt" | "lastEditedAt"
  > | null;
  createdBy?: Editor | null;
  updatedBy?: Editor | null;
  deletedBy?: Editor | null;
};

// Project only the public editor fields. GraphQL doesn't need these joins.
export function editorSql(id: Prisma.Sql) {
  return Prisma.sql`(
    SELECT jsonb_build_object('id', id, 'name', name, 'username', username, 'image', image)
    FROM "User" WHERE id=${id}
  )`;
}

// Join the unique description once, including when the same row also
// supplies the preview on a section page.
export const homeworkDescriptionJoin = Prisma.sql`LEFT JOIN "Description" d ON d."homeworkId" = h.id`;
export const homeworkDescriptionSql = Prisma.sql`jsonb_build_object('description', to_jsonb(d))`;
export const homeworkDetailsSql = Prisma.sql`jsonb_build_object(
  'description', to_jsonb(d),
  'createdBy', ${editorSql(Prisma.sql`h."createdById"`)},
  'updatedBy', ${editorSql(Prisma.sql`h."updatedById"`)},
  'deletedBy', ${editorSql(Prisma.sql`h."deletedById"`)}
)`;

export function restoreHomeworkDetails(details: RawDetails | null) {
  const { description, ...authors } = details ?? {};
  return {
    ...authors,
    description: description && {
      ...description,
      createdAt: utcTimestamp(description.createdAt),
      updatedAt: utcTimestamp(description.updatedAt),
      lastEditedAt: utcTimestamp(description.lastEditedAt),
    },
  };
}

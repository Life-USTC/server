import { type Description, Prisma, type User } from "@/generated/prisma/client";
import type { AppLocale } from "@/i18n/config";
import {
  type DbDateFields,
  type RawSection,
  restoreSection,
} from "./subscription-section-display";

type Editor = Pick<User, "id" | "name" | "username" | "image">;
type RawDetails = {
  description?: DbDateFields<
    Description,
    "createdAt" | "updatedAt" | "lastEditedAt"
  > | null;
  createdBy?: Editor | null;
  updatedBy?: Editor | null;
  deletedBy?: Editor | null;
};

export type HomeworkDisplay = {
  section: RawSection;
  details: RawDetails | null;
};

// Project only the public editor fields. GraphQL doesn't need these joins.
function editorSql(id: Prisma.Sql) {
  return Prisma.sql`(
    SELECT jsonb_build_object('id', id, 'name', name, 'username', username, 'image', image)
    FROM "User" WHERE id=${id}
  )`;
}

const description = Prisma.sql`(SELECT to_jsonb(d) FROM "Description" d WHERE d."homeworkId"=h.id)`;
export const homeworkDescriptionSql = Prisma.sql`jsonb_build_object('description', ${description})`;
export const homeworkDetailsSql = Prisma.sql`jsonb_build_object(
  'description', ${description},
  'createdBy', ${editorSql(Prisma.sql`h."createdById"`)},
  'updatedBy', ${editorSql(Prisma.sql`h."updatedById"`)},
  'deletedBy', ${editorSql(Prisma.sql`h."deletedById"`)}
)`;

export function restoreHomeworkDisplay(
  { section, details }: HomeworkDisplay,
  locale: AppLocale,
) {
  const { description, ...authors } = details ?? {};
  return {
    ...authors,
    section: restoreSection(section, locale),
    description: description && {
      ...description,
      createdAt: new Date(`${description.createdAt}Z`),
      updatedAt: new Date(`${description.updatedAt}Z`),
      lastEditedAt: description.lastEditedAt
        ? new Date(`${description.lastEditedAt}Z`)
        : null,
    },
  };
}

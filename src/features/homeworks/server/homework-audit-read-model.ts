import { type AuditLog, Prisma, type User } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import { type DbDateFields, utcTimestamp } from "@/lib/db/sql-json-dates";
import { editorSql } from "./homework-details";

type HomeworkAuditRow = Pick<
  AuditLog,
  "id" | "action" | "targetId" | "userId" | "createdAt"
> & {
  sectionId: Prisma.JsonValue;
  titleSnapshot: Prisma.JsonValue;
  user: Pick<User, "id" | "name" | "username" | "image"> | null;
};
export type RawHomeworkAuditRow = DbDateFields<HomeworkAuditRow, "createdAt">;

function homeworkAuditSql(filter: Prisma.Sql) {
  return Prisma.sql`
    SELECT a.id, a.action, a."targetId", a."userId", a."createdAt",
           a.metadata->'sectionId' AS "sectionId", a.metadata->'titleSnapshot' AS "titleSnapshot",
           ${editorSql(Prisma.sql`a."userId"`)} AS "user"
    FROM "AuditLog" a
    WHERE a."targetType"='homework'
      AND a.action IN ('homework_create','homework_update','homework_delete')
      AND ${filter}
    ORDER BY a."createdAt" DESC, a.id DESC
    LIMIT 50
  `;
}

// History is optional. A detail that asks for it sees edits from the same
// statement as the homework, including its current title and editor.
export const homeworkHistorySql = Prisma.sql`(
  SELECT jsonb_agg(entry ORDER BY entry."createdAt" DESC, entry.id DESC)
  FROM (${homeworkAuditSql(Prisma.sql`a."targetId"=h.id`)}) entry
)`;

export async function listSectionHomeworkAuditLogs(
  sectionIds: readonly number[],
) {
  if (!sectionIds.length) return [];
  const rows = await prisma.$queryRaw<HomeworkAuditRow[]>(
    homeworkAuditSql(Prisma.sql`
    a.metadata->'sectionId' IN (
      SELECT to_jsonb(id) FROM unnest(${[...sectionIds]}::integer[]) selected(id)
    )`),
  );
  return rows.map((row) => homeworkAuditLogResponse(row));
}

export function restoreHomeworkHistory(
  rows: RawHomeworkAuditRow[] | null,
  sectionId: number,
) {
  return (rows ?? []).map((row) =>
    homeworkAuditLogResponse(
      { ...row, createdAt: utcTimestamp(row.createdAt) },
      sectionId,
    ),
  );
}

function homeworkAuditLogResponse(
  row: HomeworkAuditRow,
  fallbackSectionId?: number,
) {
  return {
    id: row.id,
    action:
      row.action === "homework_create"
        ? ("created" as const)
        : row.action === "homework_update"
          ? ("updated" as const)
          : ("deleted" as const),
    titleSnapshot:
      typeof row.titleSnapshot === "string" ? row.titleSnapshot : null,
    createdAt: row.createdAt,
    sectionId:
      typeof row.sectionId === "number"
        ? row.sectionId
        : (fallbackSectionId ?? Number(row.sectionId)),
    homeworkId: row.targetId,
    actorId: row.userId,
    actor: row.user,
  };
}

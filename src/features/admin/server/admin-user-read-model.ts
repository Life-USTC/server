import { Prisma, type UserSuspension } from "@/generated/prisma/client";
import { activeSuspensionSql } from "@/lib/auth/active-suspension";
import { prisma } from "@/lib/db/prisma";
import { countedPageSql, type PageRow, selectPageSql } from "@/lib/db/sql-page";
import { containsSql, dateTableFilterSql } from "@/lib/db/sql-table-filter";
import { tableFilterChoices } from "@/lib/table-filter-query";

type AdminUsersParsedQuery = {
  pagination: {
    pageSize: number;
    skip: number;
  };
  query?: {
    search?: string | null;
    filters?: Record<string, string>;
  };
};

const adminUserListSelect = {
  id: true,
  name: true,
  username: true,
  email: true,
  isAdmin: true,
  createdAt: true,
} satisfies Prisma.UserSelect;

type UserSummary = Prisma.UserGetPayload<{
  select: typeof adminUserListSelect;
}>;
type Suspension = Pick<UserSuspension, "id" | "reason" | "expiresAt">;
type UserRow = PageRow<
  | UserSummary
  | (UserSummary & { suspensionId: string | null } & Omit<Suspension, "id">)
>;
type UserListItem = UserSummary & { activeSuspension?: Suspension | null };

const order = Prisma.sql`p."createdAt" DESC, p.id DESC`;

// Selecting both values removes the condition. Unknown values cannot widen
// the result when neither valid choice was supplied.
function choice(
  raw: string | undefined,
  yes: string,
  no: string,
  condition: Prisma.Sql,
) {
  const choices = tableFilterChoices(raw, [yes, no]);
  if (!choices || choices.length === 2) return null;
  if (!choices.length) return Prisma.sql`FALSE`;
  return choices[0] === yes ? condition : Prisma.sql`NOT (${condition})`;
}

function eligibleUsers(query: AdminUsersParsedQuery["query"]) {
  const search = query?.search?.trim();
  const filters = query?.filters ?? {};
  const where: Prisma.Sql[] = [];
  if (search) {
    const columns = [
      Prisma.sql`u.id`,
      Prisma.sql`u.name`,
      Prisma.sql`u.username`,
      Prisma.sql`u.email`,
    ];
    where.push(
      Prisma.sql`(${Prisma.join(
        columns.map((field) => containsSql(field, search)),
        " OR ",
      )})`,
    );
  }
  if (filters.name) {
    const display = Prisma.sql`COALESCE(NULLIF(u.name, ''), NULLIF(u.username, ''), NULLIF(u.email, ''), u.id)`;
    where.push(containsSql(display, filters.name));
  }
  if (filters.username)
    where.push(containsSql(Prisma.sql`u.username`, filters.username));
  if (filters.email)
    where.push(containsSql(Prisma.sql`u.email`, filters.email));
  // Under RLS even a broad ILIKE can look highly selective to the planner.
  // Build the active ID set for text filters to avoid one lookup per user.
  // Otherwise allow indexed lookups in page order.
  const materialize = where.length ? Prisma.sql`MATERIALIZED` : Prisma.empty;
  const role = choice(filters.role, "admin", "user", Prisma.sql`u."isAdmin"`);
  const suspended = choice(
    filters.suspension,
    "suspended",
    "clear",
    Prisma.sql`EXISTS (SELECT 1 FROM active_users a WHERE a."userId" = u.id)`,
  );
  const created = dateTableFilterSql(
    Prisma.sql`u."createdAt"`,
    filters,
    "createdAt",
  );
  if (role) where.push(role);
  if (suspended) where.push(suspended);
  if (created) where.push(created);

  const activeUsers = suspended
    ? Prisma.sql`WITH active_users AS ${materialize} (
        SELECT s."userId" FROM "UserSuspension" s WHERE ${activeSuspensionSql}
      )`
    : Prisma.empty;
  return Prisma.sql`
    ${activeUsers}
    SELECT u.id, u.name, u.username, u.email, u."isAdmin", u."createdAt"
    FROM "User" u
    ${where.length ? Prisma.sql`WHERE ${Prisma.join(where, " AND ")}` : Prisma.empty}
  `;
}

export async function listAdminUsers({
  pagination,
  query,
  includeActiveSuspension = false,
}: AdminUsersParsedQuery & { includeActiveSuspension?: boolean }) {
  const eligible = eligibleUsers(query);
  // Load the badge only for the selected page. The unique index on open
  // suspensions guarantees the join cannot multiply users.
  const sql = includeActiveSuspension
    ? Prisma.sql`
      ${countedPageSql(eligible, order, pagination)}
      SELECT page_total.total, p.*, s.id AS "suspensionId", s.reason, s."expiresAt"
      FROM page_total
      LEFT JOIN page_rows p ON true
      LEFT JOIN "UserSuspension" s ON s."userId" = p.id AND ${activeSuspensionSql}
      ORDER BY ${order}
    `
    : selectPageSql(eligible, order, pagination);
  const rows = await prisma.$queryRaw<UserRow[]>(sql);
  return {
    total: Number(rows[0].total),
    users: rows.flatMap<UserListItem>((row) => {
      if (row.id === null) return [];
      const { total: _, ...data } = row;
      if (!("suspensionId" in data)) return [data];
      const { suspensionId, reason, expiresAt, ...user } = data;
      return [
        {
          ...user,
          activeSuspension:
            suspensionId === null
              ? null
              : { id: suspensionId, reason, expiresAt },
        },
      ];
    }),
  };
}

export function getAdminUserListItem(id: string) {
  return prisma.user.findUnique({ where: { id }, select: adminUserListSelect });
}

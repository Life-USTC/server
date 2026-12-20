import { Prisma } from "@/generated/prisma/client";
import {
  comparisonSql,
  containsSql,
  dateTableFilterSql,
} from "@/lib/db/sql-table-filter";
import { numberTableFilter } from "@/lib/table-filter-query";

export const uploadTableFilterKeys = [
  "filename",
  "size",
  "sizeOp",
  "sizeMax",
  "createdAt",
  "createdAtOp",
  "createdAtMax",
] as const;

export function uploadTableFilterSql(filters: Record<string, string>) {
  const size = numberTableFilter(filters, "size");
  if (
    size &&
    Object.values(size).some(
      (value) =>
        typeof value !== "number" ||
        !Number.isInteger(value) ||
        value < 0 ||
        value > 2147483647,
    )
  )
    return Prisma.sql`FALSE`;

  const conditions: Prisma.Sql[] = [];
  if (filters.filename)
    conditions.push(containsSql(Prisma.sql`f.filename`, filters.filename));
  if (size) conditions.push(comparisonSql(Prisma.sql`f.size`, size));
  const date = dateTableFilterSql(
    Prisma.sql`f."createdAt"`,
    filters,
    "createdAt",
  );
  if (date) conditions.push(date);
  return conditions.length ? Prisma.join(conditions, " AND ") : null;
}

import { Prisma } from "@/generated/prisma/client";
import {
  dateTableRanges,
  numberTableFilter,
  type TableComparison,
} from "@/lib/table-filter-query";

export const uploadTableFilterKeys = [
  "filename",
  "size",
  "sizeOp",
  "sizeMax",
  "createdAt",
  "createdAtOp",
  "createdAtMax",
] as const;

// The table parser owns validation, Shanghai day bounds and the meaning of
// each operation. Only its typed values reach these fixed SQL operators.
function comparisonSql(
  column: Prisma.Sql,
  filter: TableComparison<number | Date>,
): Prisma.Sql {
  const clauses: Prisma.Sql[] = [];
  function compare(op: Prisma.Sql, value?: number | Date) {
    if (value === undefined) return;
    const parameter =
      value instanceof Date
        ? Prisma.sql`${value.toISOString()}::timestamp`
        : Prisma.sql`${value}::integer`;
    clauses.push(Prisma.sql`${column} ${op} ${parameter}`);
  }
  compare(Prisma.sql`=`, filter.equals);
  compare(Prisma.sql`>`, filter.gt);
  compare(Prisma.sql`>=`, filter.gte);
  compare(Prisma.sql`<`, filter.lt);
  compare(Prisma.sql`<=`, filter.lte);
  compare(Prisma.sql`<>`, filter.not);
  return Prisma.join(clauses, " AND ");
}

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

  const dates = dateTableRanges(filters, "createdAt");
  if (dates?.length === 0) return Prisma.sql`FALSE`;
  const conditions: Prisma.Sql[] = [];
  if (filters.filename)
    conditions.push(Prisma.sql`f.filename ILIKE ${`%${filters.filename}%`}`);
  if (size) conditions.push(comparisonSql(Prisma.sql`f.size`, size));
  if (dates) {
    const alternatives = dates.map((range) =>
      comparisonSql(Prisma.sql`f."createdAt"`, range),
    );
    conditions.push(Prisma.sql`(${Prisma.join(alternatives, " OR ")})`);
  }
  return conditions.length ? Prisma.join(conditions, " AND ") : null;
}

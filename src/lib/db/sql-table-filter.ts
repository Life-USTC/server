import { Prisma } from "@/generated/prisma/client";
import {
  dateTableRanges,
  type TableComparison,
} from "@/lib/table-filter-query";

// Callers that promise literal SQL substring search must escape the
// pattern before adding wildcards. Other filters support LIKE patterns.
export function escapeLikePattern(value: string) {
  return value.replace(/[\\%_]/g, (match) => `\\${match}`);
}

export function containsSql(expression: Prisma.Sql, value: string) {
  return Prisma.sql`${expression} ILIKE ${`%${value}%`}`;
}

// The table parser owns validation, Shanghai day bounds and the meaning of
// each operation. Only its typed values reach these fixed SQL operators.
export function comparisonSql(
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

export function dateTableFilterSql(
  column: Prisma.Sql,
  filters: Record<string, string>,
  field: string,
) {
  const dates = dateTableRanges(filters, field);
  if (!dates) return null;
  if (!dates.length) return Prisma.sql`FALSE`;
  const alternatives = dates.map((range) => comparisonSql(column, range));
  return Prisma.sql`(${Prisma.join(alternatives, " OR ")})`;
}

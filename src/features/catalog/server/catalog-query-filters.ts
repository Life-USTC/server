import { parseIdsFilter } from "@/lib/query-filter-helpers";

/** Keep one cache key per selection across URL, GraphQL and MCP inputs.
 * A scalar filter narrows a plural selection. A disjoint selection needs no read.
 */
export function normalizeCatalogFilters<T extends object>(
  input: T,
  idFields: readonly string[],
): T | null {
  const filters: Record<string, unknown> = {};
  for (const [key, raw] of Object.entries(input)) {
    const value = typeof raw === "string" ? raw.trim() : raw;
    if (value == null || value === "") continue;
    const field = key.endsWith("Ids") ? key.slice(0, -1) : key;
    if (!idFields.includes(field)) {
      filters[key] = value;
      continue;
    }
    const ids = new Set(parseIdsFilter(String(value)));
    if (!ids.size) continue;
    const previous = filters[field];
    const selection =
      previous === undefined
        ? [...ids]
        : parseIdsFilter(String(previous)).filter((id) => ids.has(id));
    if (!selection.length) return null;
    filters[field] =
      selection.length === 1
        ? selection[0]
        : selection.sort((a, b) => a - b).join(",");
  }
  return filters as T;
}

export function catalogIdCondition(value: number | string | null | undefined) {
  const ids = [
    ...new Set(
      parseIdsFilter(typeof value === "number" ? String(value) : value),
    ),
  ];
  return ids.length === 0 ? undefined : ids.length === 1 ? ids[0] : { in: ids };
}

/** Same numeric comparisons for table controls and shared Prisma readers. */
export function catalogNumericCondition(
  value: number | string | null | undefined,
  operator = "eq",
  maximum?: number | string | null,
) {
  if (value === undefined || value === null || value === "") return undefined;
  const number = Number(value);
  if (!Number.isFinite(number)) return undefined;
  switch (operator) {
    case "eq":
      return number;
    case "ne":
      return { not: number };
    case "gt":
      return { gt: number };
    case "gte":
      return { gte: number };
    case "lt":
      return { lt: number };
    case "lte":
      return { lte: number };
    case "between":
      return { gte: number, lte: Number(maximum) };
  }
}

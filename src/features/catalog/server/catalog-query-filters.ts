import { parseIdsFilter } from "@/lib/query-filter-helpers";

/** Transport spelling must not partition equivalent public reads. */
export function normalizeCatalogFilters<T extends object>(
  input: T,
  idFields: readonly string[],
): T {
  const filters = Object.fromEntries(
    Object.entries(input).flatMap(([key, value]) => {
      if (value === undefined || value === null || value === "") return [];
      if (idFields.includes(key)) {
        const ids = [...new Set(parseIdsFilter(String(value)))].sort(
          (a, b) => a - b,
        );
        return ids.length
          ? [[key, ids.length === 1 ? ids[0] : ids.join(",")]]
          : [];
      }
      const normalized = typeof value === "string" ? value.trim() : value;
      return normalized === "" ? [] : [[key, normalized]];
    }),
  );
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

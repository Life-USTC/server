import { tableFilterValues } from "@/lib/table-filters";
import { parseDateInput } from "@/lib/time/parse-date-input";
import { nextShanghaiMidnightMs } from "@/lib/time/shanghai-format";

type FilterValues = Record<string, string | null | undefined>;

// Preserve the distinction between an omitted filter and a list of unknown
// choices. An empty result must match nothing in both Prisma and raw SQL.
export function tableFilterChoices<const Choice extends string>(
  raw: string | undefined,
  allowed: readonly Choice[],
  unfiltered?: "all",
) {
  if (!raw?.trim()) return undefined;
  const values = tableFilterValues(raw);
  if (values.length === 1 && values[0] === unfiltered) return undefined;
  return allowed.filter((item) => item !== unfiltered && values.includes(item));
}

export type TableComparison<T> = {
  equals?: T;
  not?: T;
  gt?: T;
  gte?: T;
  lt?: T;
  lte?: T;
};

/** Undefined means no condition; an impossible range keeps malformed filters empty. */
export function numberTableFilter(
  values: FilterValues,
  field: string,
): TableComparison<number> | undefined {
  const raw = values[field]?.trim();
  if (!raw) return undefined;
  const value = Number(raw);
  const invalid = { gt: 0, lt: 0 };
  if (!Number.isFinite(value)) return invalid;
  switch (values[`${field}Op`] || "eq") {
    case "eq":
      return { equals: value };
    case "ne":
      return { not: value };
    case "gt":
      return { gt: value };
    case "gte":
      return { gte: value };
    case "lt":
      return { lt: value };
    case "lte":
      return { lte: value };
    case "between": {
      const upper = values[`${field}Max`]?.trim();
      const maximum = Number(upper);
      return upper && Number.isFinite(maximum) && maximum >= value
        ? { gte: value, lte: maximum }
        : invalid;
    }
    default:
      return invalid;
  }
}

function tableDay(raw: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(raw)
    ? parseDateInput(`${raw}T00:00:00`)
    : undefined;
}

// Each range is a half-open Shanghai date interval. Combine ranges with OR.
// An empty array matches nothing. Undefined means no filter.
export function dateTableRanges(
  values: FilterValues,
  field: string,
): TableComparison<Date>[] | undefined {
  const raw = values[field]?.trim();
  if (!raw) return undefined;
  const value = tableDay(raw);
  if (!value) return [];
  const next = new Date(nextShanghaiMidnightMs(value));
  switch (values[`${field}Op`] || "eq") {
    case "eq":
      return [{ gte: value, lt: next }];
    case "ne":
      return [{ lt: value }, { gte: next }];
    case "gt":
      return [{ gte: next }];
    case "gte":
      return [{ gte: value }];
    case "lt":
      return [{ lt: value }];
    case "lte":
      return [{ lt: next }];
    case "between": {
      const maximum = tableDay(values[`${field}Max`]?.trim() ?? "");
      return maximum && maximum >= value
        ? [{ gte: value, lt: new Date(nextShanghaiMidnightMs(maximum)) }]
        : [];
    }
    default:
      return [];
  }
}

// Prisma's scalar "not" negates both bounds separately. Project each
// alternative as a complete field predicate to keep the two sides disjoint.
export function dateTableWhere<T>(
  values: FilterValues,
  field: string,
  project: (range: TableComparison<Date>) => T,
) {
  const ranges = dateTableRanges(values, field);
  if (!ranges) return {};
  // Inside AND, Prisma can drop an empty OR. Keep a concrete empty interval.
  if (!ranges.length) return project({ gte: new Date(0), lt: new Date(0) });
  return { OR: ranges.map(project) };
}

export function tableFilterParams(url: URL, fields: readonly string[]) {
  return Object.fromEntries(
    fields.map((field) => [field, url.searchParams.get(field)?.trim() ?? ""]),
  );
}

export function tableFilterPageHref(
  pathname: string,
  values: FilterValues,
  page?: number,
) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(values))
    if (value?.trim()) params.set(key, value.trim());
  params.delete("page");
  if (page && page > 1) params.set("page", String(page));
  return `${pathname}${params.size ? `?${params}` : ""}`;
}

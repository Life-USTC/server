export type NumericFilterOperator =
  | "eq"
  | "ne"
  | "gt"
  | "gte"
  | "lt"
  | "lte"
  | "between";

export type TableFilterField = {
  name: string;
  label: string;
  type?: "text" | "number" | "date" | "time";
  options?: { label: string; value: string }[];
  nativeCheckbox?: boolean;
  min?: number;
  step?: number | "any";
  description?: string;
};

export type TableFilterLabels = {
  any: string;
  operator: string;
  value: string;
  maximum: string;
  clear: string;
  yes: string;
  no: string;
  operators: Record<NumericFilterOperator, string>;
};

export type TableFilterCopy = {
  applyFilters: string;
  tableFilters: TableFilterLabels;
};

export function tableFilterValues(value: string | null | undefined) {
  return [
    ...new Set(
      (value ?? "")
        .split(",")
        .map((part) => part.trim())
        .filter(Boolean),
    ),
  ];
}

export function matchTableFilter(
  value: string | number | null | undefined | readonly (string | number)[],
  field: TableFilterField,
  values: Record<string, string>,
): boolean {
  const requested = values[field.name]?.trim();
  if (!requested) return true;
  if (Array.isArray(value)) {
    return value.some((item) => matchTableFilter(item, field, values));
  }
  if (value == null || value === "") return false;
  if (field.options) {
    return tableFilterValues(requested).includes(String(value));
  }
  if (!field.type || field.type === "text") {
    return String(value)
      .toLocaleLowerCase()
      .includes(requested.toLocaleLowerCase());
  }
  const actual = field.type === "number" ? Number(value) : String(value);
  const expected = field.type === "number" ? Number(requested) : requested;
  if (
    typeof actual === "number" &&
    (!Number.isFinite(actual) || !Number.isFinite(expected))
  )
    return false;
  const operator = values[`${field.name}Op`] || "eq";
  switch (operator) {
    case "eq":
      return actual === expected;
    case "ne":
      return actual !== expected;
    case "gt":
      return actual > expected;
    case "gte":
      return actual >= expected;
    case "lt":
      return actual < expected;
    case "lte":
      return actual <= expected;
    case "between": {
      const upper = values[`${field.name}Max`]?.trim();
      if (!upper) return false;
      const maximum = field.type === "number" ? Number(upper) : upper;
      return actual >= expected && actual <= maximum;
    }
    default:
      return false;
  }
}

export function filterEntries(
  values: Record<string, string | null | undefined>,
) {
  return Object.entries(values).filter(
    (entry): entry is [string, string] =>
      entry[0] !== "page" && Boolean(entry[1]),
  );
}

export function activeTableFilters(
  path: string,
  filters: Record<string, string | null | undefined>,
  fields: TableFilterField[],
  labels: TableFilterLabels,
  entries = filterEntries(filters),
) {
  return fields.flatMap((field) => {
    const value = filters[field.name];
    if (!value) return [];
    let display = field.options
      ? tableFilterValues(value)
          .map(
            (selected) =>
              field.options?.find((option) => option.value === selected)
                ?.label ?? selected,
          )
          .join(", ")
      : value;
    if (field.type && field.type !== "text") {
      const operator = filters[`${field.name}Op`] || "eq";
      display = `${labels.operators[operator as keyof typeof labels.operators] ?? operator} ${value}${operator === "between" ? ` – ${filters[`${field.name}Max`] ?? ""}` : ""}`;
    }
    const params = new URLSearchParams(entries);
    params.delete(field.name);
    params.delete(`${field.name}Op`);
    params.delete(`${field.name}Max`);
    return [
      {
        name: field.name,
        href: params.size ? `${path}?${params}` : path,
        label: `${field.label}: ${display}`,
      },
    ];
  });
}

export function invalidTableRange(
  fields: TableFilterField[],
  values: Record<string, string>,
) {
  return fields.find(({ name, type }) => {
    if (values[`${name}Op`] !== "between") return false;
    const from = values[name];
    const to = values[`${name}Max`];
    if (!from && !to) return false;
    if (!from || !to) return true;
    return type === "number" ? Number(from) > Number(to) : from > to;
  });
}

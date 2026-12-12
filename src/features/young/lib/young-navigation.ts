import { filterEntries, tableFilterValues } from "@/lib/table-filters";

const root = "/catalog/young-events";

export function youngDetailHref(id: string): string {
  return `${root}/${encodeURIComponent(id)}`;
}

// Commas in a category are literal. Submit each selection as its own parameter.
export function youngFilterEntries(values: Record<string, string>) {
  return filterEntries(values).flatMap(([name, value]): [string, string][] =>
    name === "category"
      ? tableFilterValues(value).map((item) => [name, decodeURIComponent(item)])
      : [[name, value]],
  );
}

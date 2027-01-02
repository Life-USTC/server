import { activityHref } from "@/features/activities/lib/activity";
import { filterEntries, tableFilterValues } from "@/lib/table-filters";

export function youngDetailHref(id: string): string {
  return activityHref(id);
}

// Commas in a category are literal. Submit each selection as its own parameter.
export function youngFilterEntries(values: Record<string, string>) {
  return filterEntries(values).flatMap(([name, value]): [string, string][] =>
    name === "category"
      ? tableFilterValues(value).map((item) => [name, decodeURIComponent(item)])
      : [[name, value]],
  );
}

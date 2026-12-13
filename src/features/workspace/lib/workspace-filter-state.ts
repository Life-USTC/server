import {
  type TableFilterField,
  type TableFilterLabels,
  tableFilterValues,
} from "@/lib/table-filters";
import type { WorkspaceCommonCopy } from "./workspace-controller-types";

/** Removing one applied condition must not discard other unsubmitted drafts. */
export function withoutWorkspaceFilter(
  values: Record<string, string>,
  name: string,
) {
  return Object.fromEntries(
    Object.entries(values).filter(
      ([key]) => ![name, `${name}Op`, `${name}Max`].includes(key),
    ),
  );
}

function filterSummary(
  field: TableFilterField,
  values: Record<string, string>,
  labels: TableFilterLabels,
) {
  const value = values[field.name]?.trim();
  if (!value) return null;
  if (field.options) {
    return tableFilterValues(value)
      .map(
        (selected) =>
          field.options?.find((option) => option.value === selected)?.label ??
          selected,
      )
      .join(", ");
  }
  if (!field.type || field.type === "text") return value;
  const operator = values[`${field.name}Op`] || "eq";
  const label =
    labels.operators[operator as keyof TableFilterLabels["operators"]] ??
    operator;
  return `${label} ${value}${operator === "between" ? ` – ${values[`${field.name}Max`] || labels.maximum}` : ""}`;
}

export function workspaceFilterChips(
  fields: TableFilterField[],
  applied: Record<string, string>,
  copy: WorkspaceCommonCopy,
  removeFilter: (name: string) => void,
) {
  return fields.flatMap((field) => {
    const summary = filterSummary(field, applied, copy.tableFilters);
    if (!summary) return [];
    const label = `${field.label}: ${summary}`;
    return [
      {
        key: field.name,
        label,
        removeLabel: `${copy.taskFilters.remove}: ${label}`,
        remove: () => removeFilter(field.name),
      },
    ];
  });
}

export function invalidWorkspaceRange(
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

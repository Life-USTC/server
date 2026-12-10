import {
  matchTableFilter,
  type TableFilterField,
  type TableFilterLabels,
} from "@/lib/table-filters";
import type {
  CatalogLinkGroupEntry,
  WorkspaceCopy,
} from "./workspace-controller-types";

export function linkTableFields(
  copy: WorkspaceCopy["linkHub"],
  labels: TableFilterLabels,
  signedIn: boolean,
) {
  const columns: TableFilterField[] = [
    { name: "title", label: copy.colName },
    { name: "description", label: copy.colDescription },
  ];
  const extras: TableFilterField[] = [
    {
      name: "group",
      label: copy.filterGroup,
      options: Object.entries(copy.groups).map(([value, label]) => ({
        value,
        label,
      })),
    },
    { name: "url", label: copy.filterUrl },
    ...(signedIn
      ? [
          {
            name: "isPinned",
            label: copy.filterPinned,
            options: [
              { value: "true", label: labels.yes },
              { value: "false", label: labels.no },
            ],
          },
          {
            name: "clickCount",
            label: copy.filterVisits,
            type: "number" as const,
            min: 0,
            step: 1,
          },
        ]
      : []),
  ];
  return { columns, extras };
}

export function filterLinkGroups(
  groups: CatalogLinkGroupEntry[],
  fields: TableFilterField[],
  values: Record<string, string>,
) {
  return groups
    .map((entry) => ({
      ...entry,
      links: entry.links.filter((link) => {
        const row: Record<string, string | number> = {
          title: link.title,
          description: link.description,
          group: entry.group,
          url: link.url,
          isPinned: String(link.isPinned),
          clickCount: link.clickCount,
        };
        return fields.every((field) =>
          matchTableFilter(row[field.name], field, values),
        );
      }),
    }))
    .filter((entry) => entry.links.length > 0);
}

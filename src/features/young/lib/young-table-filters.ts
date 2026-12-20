import type { YoungListPageCopy } from "@/lib/shell/page-copy";
import { type TableFilterField, tableFilterValues } from "@/lib/table-filters";

import { youngCategories, youngCategoryLabel } from "./young-event-category";
import { youngModules } from "./young-module";

export const youngEventNumberFields = ["capacity", "appliedCount"] as const;
export const youngEventDateFields = ["startAt"] as const;
export const youngEventChoiceFields = [
  "category",
  "activityLevel",
  "organizerId",
  "active",
] as const;
export const youngOrganizerNumberFields = [
  "activeCount",
  "upcomingCount",
  "historyCount",
] as const;

export function youngEventTableFields(
  copy: YoungListPageCopy,
  categories: string[],
  organizers: { id: string; name: string }[],
  timeBasis?: string,
  selectedCategories?: string,
): TableFilterField[] {
  const c = copy.youngEvents;
  const choices = (values: string[]) =>
    values.map((value) => ({ value, label: value }));
  return [
    { name: "search", label: copy.common.search },
    { name: "startAt", label: c.eventTime, type: "date" },
    { name: "location", label: c.location },
    { name: "capacity", label: c.capacity, type: "number", min: 0, step: 1 },
    {
      name: "appliedCount",
      label: c.appliedCount,
      type: "number",
      min: 0,
      step: 1,
    },
    { name: "status", label: c.status },
    {
      name: "category",
      label: c.category,
      options: [
        ...new Set([
          ...Object.values(youngCategories),
          ...categories,
          ...tableFilterValues(selectedCategories).map(decodeURIComponent),
        ]),
      ].map((value) => ({
        value: encodeURIComponent(value),
        label: youngCategoryLabel(value, c) ?? value,
      })),
    },
    {
      name: "module",
      label: c.module,
      options: youngModules.map(({ code, label }) => ({ value: code, label })),
    },
    {
      name: "activityLevel",
      label: c.activityLevel,
      options: choices(["班级", "院级", "校级", "省级", "国家级"]),
    },
    {
      name: "organizerId",
      label: c.organizationFilter,
      nativeCheckbox: true,
      options: organizers.map((o) => ({ value: o.id, label: o.name })),
    },
    {
      name: "active",
      label: c.signupStatus,
      options: [
        { value: "true", label: c.statusActive },
        { value: "false", label: c.statusEnded },
      ],
    },
    {
      name: "timeBasis",
      label: c.timeBasis,
      options: [
        { value: "activity", label: c.eventTime },
        { value: "registration", label: c.signupWindow },
      ],
    },
    {
      name: "dateUnknown",
      label: c.unknownTime,
      options: [
        {
          value: "true",
          label:
            timeBasis === "registration"
              ? c.dateUnknownRegistration
              : timeBasis === "activity"
                ? c.dateUnknownActivity
                : c.dateUnknownAny,
        },
        {
          value: "false",
          label:
            timeBasis === "registration"
              ? c.dateKnownRegistration
              : timeBasis === "activity"
                ? c.dateKnownActivity
                : c.dateKnownAny,
        },
      ],
    },
  ];
}

export function youngOrganizerTableFields(
  copy: YoungListPageCopy,
): TableFilterField[] {
  const c = copy.youngEvents;
  return [
    { name: "search", label: c.organizer },
    {
      name: "activeCount",
      label: c.activeEvents,
      type: "number",
      min: 0,
      step: 1,
    },
    {
      name: "upcomingCount",
      label: c.upcomingEvents,
      type: "number",
      min: 0,
      step: 1,
    },
    {
      name: "historyCount",
      label: c.historyEvents,
      type: "number",
      min: 0,
      step: 1,
    },
  ];
}

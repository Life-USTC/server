import { subscriptionKindSchema } from "@/features/subscriptions/lib/subscription-kind";
import { matchTableFilter, type TableFilterField } from "@/lib/table-filters";
import { formatSemesterName } from "@/lib/text/format-semester-name";
import type {
  SubscribedSection,
  WorkspaceTabCopy,
} from "./workspace-controller-types";

type SemesterGroup = {
  key: string;
  label: string;
  startDate: string | null;
  sections: SubscribedSection[];
};

function semesterKey(section: SubscribedSection) {
  return section.semester?.id?.toString() ?? "unknown";
}

export function groupSubscribedSectionsBySemester(
  sections: SubscribedSection[],
  fallbackLabel: string,
  locale: string,
) {
  const groups = new Map<string, SemesterGroup>();
  for (const section of sections) {
    const key = semesterKey(section);
    let group = groups.get(key);
    if (!group) {
      group = {
        key,
        label: section.semester?.nameCn
          ? formatSemesterName(locale, section.semester.nameCn)
          : fallbackLabel,
        startDate: section.semester?.startDate ?? null,
        sections: [],
      };
      groups.set(key, group);
    }
    group.sections.push(section);
  }
  return Array.from(groups.values()).sort((left, right) => {
    if (left.startDate && right.startDate)
      return right.startDate.localeCompare(left.startDate);
    if (left.startDate) return -1;
    if (right.startDate) return 1;
    return right.label.localeCompare(left.label);
  });
}

type SectionFilter = TableFilterField & {
  read: (section: SubscribedSection) => Parameters<typeof matchTableFilter>[0];
};

export function subscriptionFilterFields(
  groups: SemesterGroup[],
  {
    subscriptions: copy,
    sectionDetail,
  }: Pick<WorkspaceTabCopy<"subscriptions">, "subscriptions" | "sectionDetail">,
): SectionFilter[] {
  const names = new Set<string>();
  for (const { sections } of groups) {
    for (const { teachers } of sections) {
      for (const { namePrimary } of teachers) {
        if (namePrimary) names.add(namePrimary);
      }
    }
  }
  return [
    {
      name: "course",
      label: copy.search,
      read: (section) => [section.course.namePrimary ?? "", section.code],
    },
    {
      name: "semester",
      label: copy.semester,
      options: groups.map(({ key, label }) => ({ value: key, label })),
      read: semesterKey,
    },
    {
      name: "code",
      label: copy.codeFilter,
      read: (section) => section.code,
    },
    {
      name: "kind",
      label: copy.kindEditor.title,
      options: subscriptionKindSchema.options.map((value) => ({
        value,
        label: copy.kindEditor[value],
      })),
      read: (section) => section.kind,
    },
    {
      name: "credits",
      label: copy.credits,
      type: "number",
      min: 0,
      step: 0.5,
      read: (section) => section.credits,
    },
    {
      name: "teacher",
      label: sectionDetail.teachers,
      options: Array.from(names)
        .sort()
        .map((label) => ({ value: encodeURIComponent(label), label })),
      read: (section) =>
        section.teachers.map(({ namePrimary }) =>
          encodeURIComponent(namePrimary ?? ""),
        ),
    },
  ];
}

export function filterSubscriptionGroups(
  groups: SemesterGroup[],
  fields: SectionFilter[],
  applied: Record<string, string>,
) {
  const active = fields.filter(({ name }) => applied[name]?.trim());
  if (!active.length) return groups;
  return groups
    .map((group) => ({
      ...group,
      sections: group.sections.filter((section) =>
        active.every((field) =>
          matchTableFilter(field.read(section), field, applied),
        ),
      ),
    }))
    .filter((group) => group.sections.length);
}

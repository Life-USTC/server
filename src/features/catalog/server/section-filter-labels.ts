import { sectionTableFields } from "@/features/catalog/lib/section-table-fields";
import type { AppLocale } from "@/i18n/config";
import { getMessages } from "@/i18n/messages.server";
import { prisma } from "@/lib/db/prisma";
import { localizedNamePrimary } from "@/lib/localized-name";
import {
  activeTableFilters,
  type TableFilterField,
  tableFilterValues,
} from "@/lib/table-filters";
import { formatSemesterName } from "@/lib/text/format-semester-name";
import { getSectionListFilterOptions } from "./public-catalog-filter-options";

const referenceKeys = ["teacherId", "courseJwId", "semesterJwId"] as const;
type ReferenceKey = (typeof referenceKeys)[number];
type Reference = {
  field: ReferenceKey;
  id: number;
  nameCn: string;
  nameEn: string | null;
};

/** Resolve direct links even when a combination with other filters has zero matches. */
export async function sectionReferences(q: URLSearchParams, locale: AppLocale) {
  const messages = getMessages(locale);
  const labels = messages.sections;
  const ids = (key: string) => tableFilterValues(q.get(key)).map(Number);
  const fields: TableFilterField[] = [];
  const selected = referenceKeys.filter((key) => q.has(key));
  if (selected.length) {
    const rows = await prisma.$queryRaw<Reference[]>`
      SELECT 'teacherId' AS field, id, "nameCn", "nameEn" FROM "Teacher"
      WHERE id = ANY(${ids("teacherId")}::int[])
      UNION ALL
      SELECT 'courseJwId', "jwId", "nameCn", "nameEn" FROM "Course"
      WHERE "jwId" = ANY(${ids("courseJwId")}::int[])
      UNION ALL
      SELECT 'semesterJwId', "jwId", "nameCn", NULL FROM "Semester"
      WHERE "jwId" = ANY(${ids("semesterJwId")}::int[])`;
    const names = {
      teacherId: labels.teachers,
      courseJwId: labels.courseName,
      semesterJwId: labels.semester,
    };
    for (const name of selected) {
      fields.push({
        name,
        label: names[name],
        options: rows
          .filter((row) => row.field === name)
          .map((row) => ({
            value: String(row.id),
            label:
              name === "semesterJwId"
                ? formatSemesterName(locale, row.nameCn)
                : localizedNamePrimary(locale, row.nameCn, row.nameEn),
          })),
      });
    }
  }
  if (q.has("noSemester")) {
    fields.push({
      name: "noSemester",
      label: labels.semester,
      options: [
        { value: "1", label: messages.shell.directory.unknownSemester },
      ],
    });
  }
  return fields;
}

export async function sourceSectionLabels(
  q: URLSearchParams,
  locale: AppLocale,
  origin: string,
) {
  const source = new URLSearchParams();
  for (const [key, value] of q)
    if (key.startsWith("sections.")) source.set(key.slice(9), value);
  if (!source.size) return [];
  const { shell, common, sections, subscriptions } = getMessages(locale);
  const selection = source.get("list");
  const labels = selection
    ? [
        selection === "saved"
          ? shell.directory.sourceSaved
          : shell.directory.sourceJoined,
      ]
    : source.has("any")
      ? [shell.directory.sourceAll]
      : [];
  const keys = Array.from(source.keys()).filter(
    (key) => key !== "list" && key !== "any",
  );
  if (!keys.length) return labels;
  // Teacher and term drill-down links supply all their own labels.
  const direct = new Set<string>([...referenceKeys, "noSemester"]);
  const [options, references] = await Promise.all([
    keys.some((key) => !direct.has(key))
      ? getSectionListFilterOptions(locale, origin)
      : null,
    sectionReferences(source, locale),
  ]);
  const table: TableFilterField[] = [];
  if (options) {
    const { fields, extraFields } = sectionTableFields(
      options,
      sections,
      locale,
      selection === "joined" ? subscriptions.kindEditor : undefined,
    );
    table.push(...Object.values(fields).flat(), ...extraFields);
  }
  const filters = activeTableFilters(
    "/catalog/sections",
    Object.fromEntries(source),
    [{ name: "search", label: common.search }, ...table, ...references],
    common.tableFilters,
  );
  return [...labels, ...filters.map((filter) => filter.label)];
}

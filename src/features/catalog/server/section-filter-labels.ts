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

const name = { nameCn: true, nameEn: true } as const;

/** Resolve direct links even when a combination with other filters has zero matches. */
export async function sectionReferences(q: URLSearchParams, locale: AppLocale) {
  const messages = getMessages(locale);
  const labels = messages.sections;
  const ids = (key: string) => tableFilterValues(q.get(key)).map(Number);
  const fields: TableFilterField[] = [];
  if (q.has("teacherId")) {
    const teachers = await prisma.teacher.findMany({
      select: { id: true, ...name },
      where: { id: { in: ids("teacherId") } },
    });
    fields.push({
      name: "teacherId",
      label: labels.teachers,
      options: teachers.map((t) => ({
        value: String(t.id),
        label: localizedNamePrimary(locale, t.nameCn, t.nameEn),
      })),
    });
  }
  if (q.has("courseJwId")) {
    const courses = await prisma.course.findMany({
      select: { jwId: true, ...name },
      where: { jwId: { in: ids("courseJwId") } },
    });
    fields.push({
      name: "courseJwId",
      label: labels.courseName,
      options: courses.map((c) => ({
        value: String(c.jwId),
        label: localizedNamePrimary(locale, c.nameCn, c.nameEn),
      })),
    });
  }
  if (q.has("semesterJwId")) {
    const terms = await prisma.semester.findMany({
      select: { jwId: true, nameCn: true },
      where: { jwId: { in: ids("semesterJwId") } },
    });
    fields.push({
      name: "semesterJwId",
      label: labels.semester,
      options: terms.map((term) => ({
        value: String(term.jwId),
        label: formatSemesterName(locale, term.nameCn),
      })),
    });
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
  if (!Array.from(source.keys()).some((key) => key !== "list" && key !== "any"))
    return labels;
  const [options, references] = await Promise.all([
    getSectionListFilterOptions(locale, origin),
    sectionReferences(source, locale),
  ]);
  const { fields, extraFields } = sectionTableFields(
    options,
    sections,
    locale,
    selection === "joined" ? subscriptions.kindEditor : undefined,
  );
  const filters = activeTableFilters(
    "/catalog/sections",
    Object.fromEntries(source),
    [
      { name: "search", label: common.search },
      ...Object.values(fields).flat(),
      ...extraFields,
      ...references,
    ],
    common.tableFilters,
  );
  return [...labels, ...filters.map((filter) => filter.label)];
}

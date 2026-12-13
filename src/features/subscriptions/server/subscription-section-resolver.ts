import { sectionCompactInclude } from "@/features/catalog/server/academic-query-includes";
import { toSectionCompactDto } from "@/features/catalog/server/academic-summary-dto-mappers";
import {
  catalogCodeFilter,
  catalogCodeKey,
} from "@/features/catalog/server/section-code-filter";
import { resolveSectionCodeMatchSemester } from "@/features/catalog/server/section-code-match-semester";
import { buildSectionCodeSuggestions } from "@/features/catalog/server/section-code-match-suggestions";
import type { Prisma } from "@/generated/prisma/client";
import type { AppLocale } from "@/i18n/config";
import { DEFAULT_LOCALE } from "@/i18n/config";
import { getPrisma } from "@/lib/db/prisma";
import { uniqueSectionIds } from "./subscription-section-id-helpers";

// Subscription receipts preserve the first spelling entered by the user.
export function uniqueSubscriptionCodes(codes: readonly string[]) {
  const unique = new Map<string, string>();
  for (const code of codes) {
    const key = catalogCodeKey(code);
    if (key && !unique.has(key)) unique.set(key, code.trim());
  }
  return [...unique.values()];
}

export function subscriptionCodeMatches(
  requestedCodes: readonly string[],
  sections: readonly { code: string; course: { code: string } }[],
) {
  if (!requestedCodes.length) return { matchedCodes: [], unmatchedCodes: [] };
  const found = new Set<string>();
  for (const section of sections) {
    found.add(catalogCodeKey(section.code));
    found.add(catalogCodeKey(section.course.code));
  }

  const matchedCodes: string[] = [];
  const unmatchedCodes: string[] = [];
  for (const code of requestedCodes) {
    if (found.has(catalogCodeKey(code))) matchedCodes.push(code);
    else unmatchedCodes.push(code);
  }
  return { matchedCodes, unmatchedCodes };
}

export async function resolveCalendarSubscriptionSections({
  codes = [],
  includeRetired = false,
  locale = DEFAULT_LOCALE,
  sectionIds = [],
  semesterId,
}: {
  codes?: readonly string[];
  includeRetired?: boolean;
  locale?: AppLocale;
  sectionIds?: readonly number[];
  semesterId?: number;
}) {
  const requestedSectionIds = uniqueSectionIds(sectionIds);
  const requestedCodes = uniqueSubscriptionCodes(codes);
  const semester =
    requestedCodes.length > 0 || semesterId !== undefined
      ? await resolveSectionCodeMatchSemester(semesterId)
      : null;

  if ((requestedCodes.length > 0 || semesterId !== undefined) && !semester) {
    return null;
  }

  const where: Prisma.SectionWhereInput[] = [];
  if (requestedSectionIds.length > 0) {
    where.push({
      id: { in: requestedSectionIds },
      ...(!includeRetired ? { retiredAt: null } : {}),
      ...(semester ? { semesterId: semester.id } : {}),
    });
  }
  if (semester && requestedCodes.length > 0) {
    const code = catalogCodeFilter(requestedCodes);
    where.push({
      semesterId: semester.id,
      ...(!includeRetired ? { retiredAt: null } : {}),
      OR: [{ code }, { course: { code } }],
    });
  }

  const localizedPrisma = getPrisma(locale);
  const sectionRows =
    where.length === 0
      ? []
      : await localizedPrisma.section.findMany({
          where: where.length === 1 ? where[0] : { OR: where },
          include: sectionCompactInclude,
          orderBy: [
            { semester: { jwId: "desc" } },
            { code: "asc" },
            { jwId: "asc" },
          ],
        });
  const sections = sectionRows.map((section) =>
    toSectionCompactDto(section, locale),
  );

  const foundSectionIds = new Set(sections.map((section) => section.id));
  const { matchedCodes, unmatchedCodes } = subscriptionCodeMatches(
    requestedCodes,
    sections,
  );
  const suggestions =
    semester && unmatchedCodes.length > 0
      ? await buildSectionCodeSuggestions({
          semesterId: semester.id,
          unmatchedCodes,
        })
      : {};

  return {
    semester: semester
      ? { id: semester.id, nameCn: semester.nameCn, code: semester.code }
      : null,
    matchedCodes,
    unmatchedCodes,
    matchedSectionIds: requestedSectionIds.filter((id) =>
      foundSectionIds.has(id),
    ),
    unmatchedSectionIds: requestedSectionIds.filter(
      (id) => !foundSectionIds.has(id),
    ),
    suggestions,
    sections,
    total: sections.length,
  };
}

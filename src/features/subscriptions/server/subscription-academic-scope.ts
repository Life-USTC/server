import { Prisma } from "@/generated/prisma/client";
import { type AppLocale, DEFAULT_LOCALE, isAppLocale } from "@/i18n/config";
import { withUserDbContext } from "@/lib/db/prisma";
import { activeSubscribedSectionsSql } from "./subscription-memberships";
import {
  type CalendarSection,
  compactPageSectionsSql,
  pageSectionsSql,
  type RawSection,
} from "./subscription-section-display";

// Standalone pages resolve membership under RLS. The calendar already
// narrowed the owner snapshot to active section IDs. Keep using that
// transaction for all sources, without fetching subscriptions again.
export type SubscribedSectionContext = "compact" | "full";
type CalendarSections = {
  sectionIds: readonly number[];
  sectionContext: SubscribedSectionContext;
};
export type AcademicScope =
  | { userId: string }
  | (CalendarSections & { userId: string });
export type AcademicSection<S extends AcademicScope> =
  S extends CalendarSections ? CalendarSection : RawSection;

export type CalendarWindow = CalendarSections & {
  userId: string;
  dateFrom: Date;
  dateTo: Date;
  locale: string;
};

export function calendarLocale(locale: string): AppLocale {
  return isAppLocale(locale) ? locale : DEFAULT_LOCALE;
}

export function activeSectionsSql(scope: AcademicScope, semesterId?: number) {
  if (!("sectionIds" in scope))
    return activeSubscribedSectionsSql(scope.userId, semesterId);
  return Prisma.sql`
    SELECT id FROM "Section" WHERE id=ANY(${[...scope.sectionIds]}::integer[]) AND "retiredAt" IS NULL
  `;
}

export function sectionDetailsSql(scope: AcademicScope) {
  return "sectionContext" in scope && scope.sectionContext === "compact"
    ? compactPageSectionsSql
    : pageSectionsSql;
}

export function readAcademicRows<Row>(scope: AcademicScope, sql: Prisma.Sql) {
  return withUserDbContext(scope.userId, (tx) => tx.$queryRaw<Row[]>(sql));
}

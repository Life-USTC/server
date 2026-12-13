import { buildSectionOrderBy } from "@/features/catalog/server/section-search-order";
import { parseSectionSearchQuery } from "@/features/catalog/server/section-search-parser";
import type {
  ParsedSectionSearchQuery,
  SectionSearchConditionKey,
  SectionSearchOverrides,
} from "@/features/catalog/server/section-search-types";
import type { Prisma } from "@/generated/prisma/client";
import { campusAliasMatch } from "@/lib/academic-campus";
import { ilike, searchTerms } from "@/lib/query-filter-helpers";
import { catalogNumericCondition } from "./catalog-query-filters";

function localizedNameCondition(value: string) {
  return {
    OR: [{ nameCn: ilike(value) }, { nameEn: ilike(value) }],
  };
}

function generalSearchCondition(value: string): Prisma.SectionWhereInput {
  return {
    OR: [
      { course: { nameCn: ilike(value) } },
      { course: { nameEn: ilike(value) } },
      { course: { code: ilike(value) } },
      { code: ilike(value) },
      { teachers: { some: localizedNameCondition(value) } },
    ],
  };
}

const SECTION_SEARCH_CONDITIONS: Array<{
  key: SectionSearchConditionKey;
  build: (value: string) => Prisma.SectionWhereInput | undefined;
}> = [
  {
    key: "teacher",
    build: (value) => ({
      teachers: { some: localizedNameCondition(value) },
    }),
  },
  { key: "courseCode", build: (value) => ({ course: { code: ilike(value) } }) },
  { key: "lectureCode", build: (value) => ({ code: ilike(value) }) },
  {
    key: "campus",
    build: (value) => {
      const { OR } = localizedNameCondition(value);
      const alias = campusAliasMatch(value);
      return { campus: { OR: alias ? [...OR, alias] : OR } };
    },
  },
  {
    key: "credits",
    build: (value) => {
      const credits = Number(value);
      return Number.isFinite(credits) ? { credits } : undefined;
    },
  },
  {
    key: "department",
    build: (value) => ({
      openDepartment: localizedNameCondition(value),
    }),
  },
  {
    key: "semester",
    build: (value) => ({ semester: { nameCn: ilike(value) } }),
  },
  {
    key: "category",
    build: (value) => ({
      course: { category: localizedNameCondition(value) },
    }),
  },
  {
    key: "level",
    build: (value) => ({
      course: { educationLevel: localizedNameCondition(value) },
    }),
  },
  {
    key: "classType",
    build: (value) => ({
      course: { classType: localizedNameCondition(value) },
    }),
  },
];

function trimmedString(value: string | null | undefined) {
  const trimmed = value?.trim();
  return trimmed || undefined;
}

function applySearchOverrides(
  parsed: ParsedSectionSearchQuery,
  overrides: SectionSearchOverrides,
): ParsedSectionSearchQuery {
  const teacher = trimmedString(overrides.teacher);
  const courseCode = trimmedString(overrides.courseCode);
  const lectureCode = trimmedString(overrides.sectionCode);
  const sort = trimmedString(overrides.sort);
  const requestedOrder = trimmedString(overrides.order)?.toLowerCase();
  const order =
    requestedOrder === "asc" || requestedOrder === "desc"
      ? requestedOrder
      : undefined;
  const credits =
    overrides.credits === null || overrides.credits === undefined
      ? undefined
      : trimmedString(String(overrides.credits));

  return {
    ...parsed,
    ...(teacher ? { teacher } : {}),
    ...(courseCode ? { courseCode } : {}),
    ...(lectureCode ? { lectureCode } : {}),
    ...(credits ? { credits } : {}),
    ...(sort ? { sort } : {}),
    ...(order ? { order } : {}),
  };
}

export function buildSectionSearchWhere(
  search?: string,
  overrides: SectionSearchOverrides = {},
): {
  where?: Prisma.SectionWhereInput;
  orderBy?: Prisma.SectionOrderByWithRelationInput;
} {
  const parsed = applySearchOverrides(
    parseSectionSearchQuery(search ?? ""),
    overrides,
  );
  const orderBy = buildSectionOrderBy(parsed.sort, parsed.order || "asc");
  const conditions = SECTION_SEARCH_CONDITIONS.flatMap((field) => {
    const value = parsed[field.key];
    const condition =
      field.key === "credits" && overrides.credits != null
        ? {
            credits: catalogNumericCondition(
              overrides.credits,
              overrides.creditsOp,
              overrides.creditsMax,
            ),
          }
        : value
          ? field.build(value)
          : undefined;
    return condition ? [condition] : [];
  });

  if (parsed.general) {
    conditions.push(...searchTerms(parsed.general).map(generalSearchCondition));
  }

  return {
    where: conditions.length > 0 ? { AND: conditions } : undefined,
    orderBy,
  };
}

import { Prisma } from "@/generated/prisma/client";
import { campusAliasMatch } from "@/lib/academic-campus";
import { containsSql as contains } from "@/lib/db/sql-table-filter";
import { searchTerms } from "@/lib/query-filter-helpers";
import { parseSectionSearchQuery } from "./section-search-parser";

export type CatalogTableFilters = Record<string, string | undefined>;
export type CatalogTableKind = "courses" | "teachers" | "sections";

const column = (alias: string, field: string) =>
  Prisma.raw(`"${alias}"."${field}"`);
const nameContains = (alias: string, value: string) =>
  Prisma.sql`(${contains(column(alias, "nameCn"), value)} OR ${contains(column(alias, "nameEn"), value)})`;
const teacherCount = Prisma.sql`(SELECT COUNT(*) FROM "_SectionTeachers" AS "st" WHERE "st"."A" = "s"."id")`;
export const activeSectionCount = Prisma.sql`(SELECT COUNT(*) FROM "_SectionTeachers" AS "st" JOIN "Section" AS "active" ON "active"."id" = "st"."A" WHERE "st"."B" = "t"."id" AND "active"."retiredAt" IS NULL)`;
const teacherContains = (value: string) =>
  Prisma.sql`EXISTS (SELECT 1 FROM "_SectionTeachers" AS "st" JOIN "Teacher" AS "t" ON "t"."id" = "st"."B" WHERE "st"."A" = "s"."id" AND ${nameContains("t", value)})`;

function addIds(
  conditions: Prisma.Sql[],
  filters: CatalogTableFilters,
  key: string,
  expression: Prisma.Sql,
) {
  if (filters[key])
    conditions.push(
      Prisma.sql`${expression} IN (${Prisma.join(filters[key].split(",").map(Number))})`,
    );
}

function addText(
  conditions: Prisma.Sql[],
  filters: CatalogTableFilters,
  key: string,
  expression: Prisma.Sql,
) {
  if (filters[key]) conditions.push(contains(expression, filters[key]));
}

function addNumeric(
  conditions: Prisma.Sql[],
  filters: CatalogTableFilters,
  key: string,
  expression: Prisma.Sql,
) {
  const input = filters[key];
  if (input === undefined) return;
  const value = Number(input);
  switch (filters[`${key}Op`] ?? "eq") {
    case "eq":
      conditions.push(Prisma.sql`${expression} = ${value}`);
      break;
    case "ne":
      conditions.push(Prisma.sql`${expression} <> ${value}`);
      break;
    case "gt":
      conditions.push(Prisma.sql`${expression} > ${value}`);
      break;
    case "gte":
      conditions.push(Prisma.sql`${expression} >= ${value}`);
      break;
    case "lt":
      conditions.push(Prisma.sql`${expression} < ${value}`);
      break;
    case "lte":
      conditions.push(Prisma.sql`${expression} <= ${value}`);
      break;
    case "between":
      conditions.push(
        Prisma.sql`${expression} BETWEEN ${value} AND ${Number(filters[`${key}Max`])}`,
      );
      break;
  }
}

function courseConditions(filters: CatalogTableFilters) {
  const conditions: Prisma.Sql[] = [];
  if (filters.list === "saved")
    conditions.push(Prisma.sql`EXISTS (
    SELECT 1 FROM "SavedItem" f
    WHERE f."courseJwId" = "c"."jwId" AND f."userId" = current_setting('app.user_id', true)
  )`);
  for (const key of ["categoryId", "classTypeId", "educationLevelId"])
    addIds(conditions, filters, key, column("c", key));
  if (filters.name) conditions.push(nameContains("c", filters.name));
  addText(conditions, filters, "code", column("c", "code"));
  if (filters.search)
    conditions.push(
      Prisma.sql`(${nameContains("c", filters.search)} OR ${contains(column("c", "code"), filters.search)})`,
    );
  return conditions;
}

function teacherConditions(filters: CatalogTableFilters) {
  const conditions: Prisma.Sql[] = [];
  if (filters.list === "saved")
    conditions.push(Prisma.sql`EXISTS (
    SELECT 1 FROM "SavedItem" f
    WHERE f."teacherId" = "t"."id" AND f."userId" = current_setting('app.user_id', true)
  )`);
  const related = Object.entries(filters).filter(([key]) =>
    key.startsWith("sections."),
  );
  if (related.length) {
    const source = buildCatalogTableQuery(
      "sections",
      Object.fromEntries(
        related.map(([key, value]) => [key.slice("sections.".length), value]),
      ),
    );
    conditions.push(Prisma.sql`EXISTS (SELECT 1 FROM ${source.from}
      JOIN "_SectionTeachers" AS rel ON rel."A" = "s"."id"
      WHERE rel."B" = "t"."id" AND ${source.where})`);
  }
  for (const key of ["departmentId", "teacherTitleId"])
    addIds(conditions, filters, key, column("t", key));
  if (filters.name) conditions.push(nameContains("t", filters.name));
  for (const key of ["code", "email"])
    addText(conditions, filters, key, column("t", key));
  if (filters.search)
    conditions.push(
      Prisma.sql`(${nameContains("t", filters.search)} OR ${contains(column("t", "code"), filters.search)})`,
    );
  addNumeric(
    conditions,
    filters,
    "sectionCount",
    Prisma.sql`coalesce(teaching.sections, 0)`,
  );
  return conditions;
}

function sectionQuery(
  filters: CatalogTableFilters,
  joinedSectionIds?: number[],
) {
  const conditions: Prisma.Sql[] = [];
  // Historical saved and joined records keep their public detail address.
  if (!filters.list) conditions.push(Prisma.sql`"s"."retiredAt" IS NULL`);
  if (filters.noSemester) conditions.push(Prisma.sql`"s"."semesterId" IS NULL`);
  if (filters.list === "joined")
    conditions.push(
      joinedSectionIds
        ? Prisma.sql`"s"."id" = ANY(${joinedSectionIds}::integer[])`
        : Prisma.sql`EXISTS (
    SELECT 1 FROM "UserSectionSubscription" u
    WHERE u."sectionId" = "s"."id" AND u."userId" = current_setting('app.user_id', true)
      ${filters.kind ? Prisma.sql`AND u.kind::text IN (${Prisma.join(filters.kind.split(","))})` : Prisma.empty}
  )`,
    );
  if (filters.list === "saved")
    conditions.push(Prisma.sql`EXISTS (
    SELECT 1 FROM "SavedItem" f
    WHERE f."sectionJwId" = "s"."jwId" AND f."userId" = current_setting('app.user_id', true)
  )`);
  addIds(conditions, filters, "courseId", column("s", "courseId"));
  addIds(conditions, filters, "courseJwId", column("c", "jwId"));
  addIds(conditions, filters, "semesterJwId", column("m", "jwId"));
  addIds(conditions, filters, "ids", column("s", "id"));
  addIds(conditions, filters, "jwIds", column("s", "jwId"));
  if (filters.teacherId || filters.teacherCode) {
    const teacherConditions: Prisma.Sql[] = [];
    // The membership already holds the instructor ID. Only a code lookup
    // needs the teacher table, and both filters must match the same person.
    addIds(teacherConditions, filters, "teacherId", column("st", "B"));
    if (filters.teacherCode)
      teacherConditions.push(Prisma.sql`"t"."code" = ${filters.teacherCode}`);
    conditions.push(
      Prisma.sql`EXISTS (SELECT 1 FROM "_SectionTeachers" AS "st"
        ${filters.teacherCode ? Prisma.sql`JOIN "Teacher" AS "t" ON "t"."id" = "st"."B"` : Prisma.empty}
        WHERE "st"."A" = "s"."id" AND ${conjunction(teacherConditions)})`,
    );
  }

  for (const key of ["semesterId", "campusId"])
    addIds(conditions, filters, key, column("s", key));
  addIds(conditions, filters, "departmentId", column("s", "openDepartmentId"));
  for (const key of ["categoryId", "classTypeId", "educationLevelId"])
    addIds(conditions, filters, key, column("c", key));
  if (filters.courseName)
    conditions.push(nameContains("c", filters.courseName));
  for (const key of ["credits", "stdCount", "limitCount"])
    addNumeric(conditions, filters, key, column("s", key));
  addNumeric(conditions, filters, "teacherCount", teacherCount);

  // Explicit controls retain precedence over the same advanced-search tag.
  const parsed = parseSectionSearchQuery(filters.search ?? "");
  const teacher = filters.teacher ?? parsed.teacher;
  const courseCode = filters.courseCode ?? parsed.courseCode;
  const sectionCode = filters.sectionCode ?? parsed.lectureCode;
  if (teacher) conditions.push(teacherContains(teacher));
  if (courseCode) conditions.push(contains(column("c", "code"), courseCode));
  if (sectionCode) conditions.push(contains(column("s", "code"), sectionCode));
  if (
    filters.credits === undefined &&
    parsed.credits &&
    Number.isFinite(Number(parsed.credits))
  ) {
    conditions.push(Prisma.sql`"s"."credits" = ${Number(parsed.credits)}`);
  }
  if (parsed.campus) {
    const names = nameContains("p", parsed.campus);
    const alias = campusAliasMatch(parsed.campus);
    conditions.push(
      alias
        ? Prisma.sql`(${names} OR (
            "p"."jwId" = ${alias.jwId}
            AND "p"."nameCn" = ${alias.nameCn}
            AND "p"."nameEn" = ${alias.nameEn}
          ))`
        : names,
    );
  }
  for (const [key, alias] of [
    ["department", "d"],
    ["category", "g"],
    ["level", "e"],
    ["classType", "l"],
  ] as const) {
    if (parsed[key]) conditions.push(nameContains(alias, parsed[key]));
  }
  if (parsed.semester)
    conditions.push(contains(column("m", "nameCn"), parsed.semester));
  if (parsed.general) {
    for (const term of searchTerms(parsed.general)) {
      conditions.push(
        Prisma.sql`(${nameContains("c", term)} OR ${contains(column("c", "code"), term)} OR ${contains(column("s", "code"), term)} OR ${teacherContains(term)})`,
      );
    }
  }
  const sorts: Record<string, Prisma.Sql> = {
    credits: column("s", "credits"),
    credit: column("s", "credits"),
    capacity: column("s", "stdCount"),
    semester: column("m", "jwId"),
    course: column("c", "nameCn"),
    coursename: column("c", "nameCn"),
    code: column("s", "code"),
    sectioncode: column("s", "code"),
    teacher: teacherCount,
    campus: column("p", "nameCn"),
  };
  const sort = sorts[(filters.sort ?? parsed.sort ?? "").toLowerCase()];
  const direction =
    (filters.order ?? parsed.order) === "desc"
      ? Prisma.sql`DESC`
      : Prisma.sql`ASC`;
  const orderBy = sort
    ? Prisma.sql`${sort} ${direction}, "s"."jwId" ASC`
    : Prisma.sql`"m"."jwId" DESC, "s"."jwId" ASC`;
  return { conditions, orderBy };
}

/** Only static SQL identifiers/operators are interpolated; all form values are bound. */
export function buildCatalogTableQuery(
  kind: CatalogTableKind,
  filters: CatalogTableFilters,
  joinedSectionIds?: number[],
) {
  if (kind === "courses")
    return {
      id: column("c", "id"),
      from: Prisma.sql`"Course" AS "c"`,
      where: conjunction(courseConditions(filters)),
      orderBy: Prisma.sql`"c"."code" ASC, "c"."jwId" ASC`,
      filters,
    };
  if (kind === "teachers")
    return {
      id: column("t", "id"),
      from:
        filters.sectionCount === undefined
          ? Prisma.sql`"Teacher" AS "t"`
          : Prisma.sql`"Teacher" AS "t"
          LEFT JOIN (
            SELECT st."B", count(*) AS sections
            FROM "_SectionTeachers" st
            JOIN "Section" active ON active.id = st."A"
            WHERE active."retiredAt" IS NULL
            GROUP BY st."B"
          ) teaching ON teaching."B" = t.id`,
      where: conjunction(teacherConditions(filters)),
      orderBy: Prisma.sql`"t"."nameCn" ASC, "t"."jwId" ASC`,
      filters,
    };
  const { conditions, orderBy } = sectionQuery(filters, joinedSectionIds);
  return {
    id: column("s", "id"),
    from: Prisma.sql`"Section" AS "s"
      LEFT JOIN "Course" AS "c" ON "c"."id" = "s"."courseId"
      LEFT JOIN "Semester" AS "m" ON "m"."id" = "s"."semesterId"
      LEFT JOIN "Campus" AS "p" ON "p"."id" = "s"."campusId"
      LEFT JOIN "Department" AS "d" ON "d"."id" = "s"."openDepartmentId"
      LEFT JOIN "CourseCategory" AS "g" ON "g"."id" = "c"."categoryId"
      LEFT JOIN "EducationLevel" AS "e" ON "e"."id" = "c"."educationLevelId"
      LEFT JOIN "ClassType" AS "l" ON "l"."id" = "c"."classTypeId"`,
    where: conjunction(conditions),
    orderBy,
    filters,
  };
}

function conjunction(conditions: Prisma.Sql[]) {
  return conditions.length
    ? Prisma.join(
        conditions.map((condition) => Prisma.sql`(${condition})`),
        " AND ",
      )
    : Prisma.sql`TRUE`;
}

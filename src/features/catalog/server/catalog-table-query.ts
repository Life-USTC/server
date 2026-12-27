import { Prisma } from "@/generated/prisma/client";
import { campusAliasMatch } from "@/lib/academic-campus";
import { containsSql as contains } from "@/lib/db/sql-table-filter";
import { searchTerms } from "@/lib/query-filter-helpers";
import { parseSectionSearchQuery } from "./section-search-parser";

export type CatalogTableFilters = Record<string, string | undefined>;
export type CatalogTableKind = "courses" | "teachers" | "sections";

const columns = {
  c: {
    id: Prisma.sql`"c"."id"`,
    jwId: Prisma.sql`"c"."jwId"`,
    code: Prisma.sql`"c"."code"`,
    nameCn: Prisma.sql`"c"."nameCn"`,
    nameEn: Prisma.sql`"c"."nameEn"`,
    categoryId: Prisma.sql`"c"."categoryId"`,
    classTypeId: Prisma.sql`"c"."classTypeId"`,
    educationLevelId: Prisma.sql`"c"."educationLevelId"`,
  },
  t: {
    id: Prisma.sql`"t"."id"`,
    code: Prisma.sql`"t"."code"`,
    email: Prisma.sql`"t"."email"`,
    nameCn: Prisma.sql`"t"."nameCn"`,
    nameEn: Prisma.sql`"t"."nameEn"`,
    departmentId: Prisma.sql`"t"."departmentId"`,
    teacherTitleId: Prisma.sql`"t"."teacherTitleId"`,
  },
  s: {
    id: Prisma.sql`"s"."id"`,
    jwId: Prisma.sql`"s"."jwId"`,
    courseId: Prisma.sql`"s"."courseId"`,
    openDepartmentId: Prisma.sql`"s"."openDepartmentId"`,
    semesterId: Prisma.sql`"s"."semesterId"`,
    campusId: Prisma.sql`"s"."campusId"`,
    credits: Prisma.sql`"s"."credits"`,
    stdCount: Prisma.sql`"s"."stdCount"`,
    limitCount: Prisma.sql`"s"."limitCount"`,
    code: Prisma.sql`"s"."code"`,
  },
  st: {
    A: Prisma.sql`"st"."A"`,
    B: Prisma.sql`"st"."B"`,
  },
  m: {
    jwId: Prisma.sql`"m"."jwId"`,
    nameCn: Prisma.sql`"m"."nameCn"`,
  },
  p: {
    nameCn: Prisma.sql`"p"."nameCn"`,
    nameEn: Prisma.sql`"p"."nameEn"`,
  },
  d: {
    nameCn: Prisma.sql`"d"."nameCn"`,
    nameEn: Prisma.sql`"d"."nameEn"`,
  },
  g: {
    nameCn: Prisma.sql`"g"."nameCn"`,
    nameEn: Prisma.sql`"g"."nameEn"`,
  },
  e: {
    nameCn: Prisma.sql`"e"."nameCn"`,
    nameEn: Prisma.sql`"e"."nameEn"`,
  },
  l: {
    nameCn: Prisma.sql`"l"."nameCn"`,
    nameEn: Prisma.sql`"l"."nameEn"`,
  },
} as const;
const nameContains = (
  alias: "c" | "t" | "p" | "d" | "g" | "e" | "l",
  value: string,
) =>
  Prisma.sql`(${contains(columns[alias].nameCn, value)} OR ${contains(columns[alias].nameEn, value)})`;
const sectionTeachers = (id: Prisma.Sql) =>
  Prisma.sql`FROM "_SectionTeachers" membership WHERE membership."A" = ${id}`;
const teacherCount = (id: Prisma.Sql) =>
  Prisma.sql`(SELECT count(*) ${sectionTeachers(id)})`;
const hasTeacher = Prisma.sql`EXISTS (SELECT 1 ${sectionTeachers(columns.s.id)})`;
const presencePredicates = {
  assigned: hasTeacher,
  unassigned: Prisma.sql`NOT ${hasTeacher}`,
  all: Prisma.sql`TRUE`,
  none: Prisma.sql`FALSE`,
};
export const activeSectionCount = Prisma.sql`(
  SELECT COUNT(*)
  FROM "_SectionTeachers" AS "st"
  JOIN "Section" AS "active" ON "active"."id" = "st"."A"
  WHERE "st"."B" = "t"."id" AND "active"."retiredAt" IS NULL
)`;

const teacherContains = (value: string) => Prisma.sql`EXISTS (
  SELECT 1
  FROM "_SectionTeachers" AS "st"
  JOIN "Teacher" AS "t" ON "t"."id" = "st"."B"
  WHERE "st"."A" = "s"."id" AND ${nameContains("t", value)}
)`;

// Match each source at its own indexed columns before joining to sections.
// A single OR across course, teacher and section defeats those indexes.
function matchingSectionIds(term: string) {
  return Prisma.sql`
    SELECT class.id
    FROM "Section" class
    WHERE ${contains(Prisma.sql`class.code`, term)}
    UNION ALL
    SELECT class.id
    FROM "Course" c JOIN "Section" class ON class."courseId" = c.id
    WHERE ${nameContains("c", term)} OR ${contains(columns.c.code, term)}
    UNION ALL
    SELECT st."A"
    FROM "Teacher" t JOIN "_SectionTeachers" st ON st."B" = t.id
    WHERE ${nameContains("t", term)}
  `;
}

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

// A class has a non-negative integer number of teachers. At the zero
// boundary, PostgreSQL can check membership in bulk instead of counting
// assignments separately for each class in the page and total queries.
function teacherPresence(filters: CatalogTableFilters) {
  if (filters.teacherCount === undefined) return;
  const count = Number(filters.teacherCount);
  const op = filters.teacherCountOp ?? "eq";
  if (count === 0) {
    if (op === "gte") return "all";
    if (op === "lt") return "none";
    if (op === "ne" || op === "gt") return "assigned";
    if (
      op === "eq" ||
      op === "lte" ||
      (op === "between" && Number(filters.teacherCountMax) === 0)
    )
      return "unassigned";
  }
  if (count === 1) {
    if (op === "gte") return "assigned";
    if (op === "lt") return "unassigned";
  }
}

function courseQuery(filters: CatalogTableFilters) {
  const conditions: Prisma.Sql[] = [];
  if (filters.list === "saved")
    conditions.push(Prisma.sql`EXISTS (
    SELECT 1 FROM "SavedItem" f
    WHERE f."courseJwId" = "c"."jwId" AND f."userId" = current_setting('app.user_id', true)
  )`);
  for (const key of ["categoryId", "classTypeId", "educationLevelId"] as const)
    addIds(conditions, filters, key, columns.c[key]);
  if (filters.name) conditions.push(nameContains("c", filters.name));
  addText(conditions, filters, "code", columns.c.code);
  if (filters.search)
    conditions.push(
      Prisma.sql`(${nameContains("c", filters.search)} OR ${contains(columns.c.code, filters.search)})`,
    );
  return {
    id: columns.c.id,
    singlePass: false,
    from: Prisma.sql`"Course" AS "c"`,
    where: conjunction(conditions),
    orderBy: Prisma.sql`"c"."code" ASC, "c"."jwId" ASC`,
    filters,
  };
}

function teacherQuery(filters: CatalogTableFilters) {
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
    const source = sectionQuery(
      Object.fromEntries(
        related.map(([key, value]) => [key.slice("sections.".length), value]),
      ),
    );
    conditions.push(Prisma.sql`EXISTS (SELECT 1 FROM ${source.from}
      JOIN "_SectionTeachers" AS rel ON rel."A" = "s"."id"
      WHERE rel."B" = "t"."id" AND ${source.where})`);
  }
  for (const key of ["departmentId", "teacherTitleId"] as const)
    addIds(conditions, filters, key, columns.t[key]);
  if (filters.name) conditions.push(nameContains("t", filters.name));
  for (const key of ["code", "email"] as const)
    addText(conditions, filters, key, columns.t[key]);
  if (filters.search)
    conditions.push(
      Prisma.sql`(${nameContains("t", filters.search)} OR ${contains(columns.t.code, filters.search)})`,
    );
  addNumeric(
    conditions,
    filters,
    "sectionCount",
    Prisma.sql`coalesce(teaching.sections, 0)`,
  );
  return {
    id: columns.t.id,
    singlePass: filters.sectionCount !== undefined || related.length > 0,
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
    where: conjunction(conditions),
    orderBy: Prisma.sql`"t"."nameCn" ASC, "t"."jwId" ASC`,
    filters,
  };
}

function sectionQuery(
  filters: CatalogTableFilters,
  joinedSectionIds?: number[],
) {
  const conditions: Prisma.Sql[] = [];
  if (filters.noSemester) conditions.push(Prisma.sql`"s"."semesterId" IS NULL`);
  if (filters.list === "saved") {
    if (joinedSectionIds) {
      conditions.push(
        Prisma.sql`"s"."id" = ANY(${joinedSectionIds}::integer[])`,
      );
    } else {
      const kind = filters.kind
        ? Prisma.sql`AND u.kind::text IN (${Prisma.join(filters.kind.split(","))})`
        : Prisma.empty;
      conditions.push(Prisma.sql`EXISTS (
        SELECT 1
        FROM "UserSectionSubscription" u
        WHERE u."sectionId" = "s"."id"
          AND u."userId" = current_setting('app.user_id', true)
          ${kind}
      )`);
    }
  }
  addIds(conditions, filters, "courseId", columns.s.courseId);
  addIds(conditions, filters, "courseJwId", columns.c.jwId);
  addIds(conditions, filters, "semesterJwId", columns.m.jwId);
  addIds(conditions, filters, "ids", columns.s.id);
  addIds(conditions, filters, "jwIds", columns.s.jwId);
  const byTeacher = filters.teacherId || filters.teacherCode;
  if (byTeacher) {
    const teacherConditions: Prisma.Sql[] = [];
    // The membership already holds the instructor ID. Only a code lookup
    // needs the teacher table, and both filters must match the same person.
    addIds(teacherConditions, filters, "teacherId", columns.st.B);
    if (filters.teacherCode)
      teacherConditions.push(Prisma.sql`"t"."code" = ${filters.teacherCode}`);
    // Count all co-teachers of the matched assignment, without looking up
    // the teacher count for every unrelated section.
    addNumeric(
      teacherConditions,
      filters,
      "teacherCount",
      teacherCount(columns.st.A),
    );
    conditions.push(
      Prisma.sql`EXISTS (SELECT 1 FROM "_SectionTeachers" AS "st"
        ${filters.teacherCode ? Prisma.sql`JOIN "Teacher" AS "t" ON "t"."id" = "st"."B"` : Prisma.empty}
        WHERE "st"."A" = "s"."id" AND ${conjunction(teacherConditions)})`,
    );
  }

  for (const key of ["semesterId", "campusId"] as const)
    addIds(conditions, filters, key, columns.s[key]);
  addIds(conditions, filters, "departmentId", columns.s.openDepartmentId);
  for (const key of ["categoryId", "classTypeId", "educationLevelId"] as const)
    addIds(conditions, filters, key, columns.c[key]);
  if (filters.courseName)
    conditions.push(nameContains("c", filters.courseName));
  for (const key of ["credits", "stdCount", "limitCount"] as const)
    addNumeric(conditions, filters, key, columns.s[key]);

  // Explicit controls retain precedence over the same advanced-search tag.
  const parsed = parseSectionSearchQuery(filters.search ?? "");
  const teacher = filters.teacher ?? parsed.teacher;
  const courseCode = filters.courseCode ?? parsed.courseCode;
  const sectionCode = filters.sectionCode ?? parsed.lectureCode;
  if (teacher) conditions.push(teacherContains(teacher));
  if (courseCode) conditions.push(contains(columns.c.code, courseCode));
  if (sectionCode) conditions.push(contains(columns.s.code, sectionCode));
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
    conditions.push(contains(columns.m.nameCn, parsed.semester));
  const terms = searchTerms(parsed.general ?? "");
  // Course and class codes produce a small candidate set. Resolving the IDs
  // first lets PostgreSQL use the primary key despite imprecise join estimates.
  const codeSearch =
    terms.length === 1 && /^[a-z]+\d+[a-z0-9.-]*$/i.test(terms[0]);
  for (const term of terms) {
    const ids = matchingSectionIds(term);
    conditions.push(
      codeSearch
        ? Prisma.sql`s.id = ANY(ARRAY(${ids}))`
        : Prisma.sql`s.id IN (${ids})`,
    );
  }
  const sortKey = (filters.sort ?? parsed.sort ?? "").toLowerCase();
  // Aggregate the full membership table only for an unrestricted count
  // filter or sort. A course, term or personal selection can use its own IDs.
  const unrestricted = !filters.list && conditions.length === 0;
  const presence =
    unrestricted && sortKey !== "teacher"
      ? teacherPresence(filters)
      : undefined;
  const joinCounts =
    unrestricted &&
    !presence &&
    (sortKey === "teacher" || filters.teacherCount !== undefined);
  const count = joinCounts
    ? Prisma.sql`coalesce(staff.teachers, 0)`
    : teacherCount(columns.s.id);
  if (!byTeacher) {
    if (presence) conditions.push(presencePredicates[presence]);
    else addNumeric(conditions, filters, "teacherCount", count);
  }
  // Existing personal favorites include historical sections.
  if (!filters.list) conditions.push(Prisma.sql`"s"."retiredAt" IS NULL`);
  const sorts: Record<string, Prisma.Sql> = {
    credits: columns.s.credits,
    credit: columns.s.credits,
    capacity: columns.s.stdCount,
    semester: columns.m.jwId,
    course: columns.c.nameCn,
    coursename: columns.c.nameCn,
    code: columns.s.code,
    sectioncode: columns.s.code,
    teacher: count,
    campus: columns.p.nameCn,
  };
  const sort = Object.hasOwn(sorts, sortKey) ? sorts[sortKey] : undefined;
  const direction =
    (filters.order ?? parsed.order) === "desc"
      ? Prisma.sql`DESC`
      : Prisma.sql`ASC`;
  const orderBy = sort
    ? Prisma.sql`${sort} ${direction}, "s"."jwId" ASC`
    : Prisma.sql`"m"."jwId" DESC, "s"."jwId" ASC`;
  const teacherCounts = joinCounts
    ? Prisma.sql`LEFT JOIN (
        SELECT "A", count(*) AS teachers FROM "_SectionTeachers" GROUP BY "A"
      ) staff ON staff."A" = s.id`
    : Prisma.empty;
  // The unassigned list is sparse. For the much larger assigned list,
  // a limited ordered page avoids numbering almost the entire catalog.
  const singlePass = Boolean(
    byTeacher || joinCounts || presence === "unassigned" || parsed.general,
  );
  return {
    id: columns.s.id,
    singlePass,
    from: Prisma.sql`"Section" AS "s"
      ${teacherCounts}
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

/** Only static SQL identifiers/operators are interpolated; all form values are bound. */
export function buildCatalogTableQuery(
  kind: CatalogTableKind,
  filters: CatalogTableFilters,
  joinedSectionIds?: number[],
) {
  switch (kind) {
    case "courses":
      return courseQuery(filters);
    case "teachers":
      return teacherQuery(filters);
    case "sections":
      return sectionQuery(filters, joinedSectionIds);
  }
}

function conjunction(conditions: Prisma.Sql[]) {
  return conditions.length
    ? Prisma.join(
        conditions.map((condition) => Prisma.sql`(${condition})`),
        " AND ",
      )
    : Prisma.sql`TRUE`;
}

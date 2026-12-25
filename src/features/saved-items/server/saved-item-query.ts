import { publicPublicationWhereSql } from "@/features/publications/server/publication-public-read-service";
import type { PublicationReadFilters } from "@/features/publications/server/publication-public-types";
import {
  organizerFavoritesSql,
  organizerHasDetailSql,
} from "@/features/young/server/young-organizer-favorite-query";
import { Prisma } from "@/generated/prisma/client";
import { countedPageSql, type RowRange } from "@/lib/db/sql-page";
import { containsSql, escapeLikePattern } from "@/lib/db/sql-table-filter";
import type { SavedItemType, SavedTarget } from "../lib/saved-target";
import { type SavedItemQuery, savedItemType } from "./schema";

export type SavedPageQuery = SavedItemQuery & {
  publicationType?: PublicationReadFilters["type"];
};

// These records have no schedule or follow of their own.
export const bookmarkColumns = {
  course: {
    column: "courseJwId",
    sql: Prisma.sql`"courseJwId"`,
    numeric: true,
  },
  teacher: { column: "teacherId", sql: Prisma.sql`"teacherId"`, numeric: true },
  publication: {
    column: "publicationId",
    sql: Prisma.sql`"publicationId"`,
    numeric: false,
  },
  room: { column: "roomCode", sql: Prisma.sql`"roomCode"`, numeric: false },
} as const satisfies Record<
  string,
  {
    column: keyof Prisma.SavedItemWhereInput;
    sql: Prisma.Sql;
    numeric: boolean;
  }
>;
export type BookmarkType = keyof typeof bookmarkColumns;

const publicationJoins = Prisma.sql`JOIN "Publication" p ON p.id = b.id
  LEFT JOIN "PublicationRevision" cr ON cr.id = p."currentRevisionId"
  LEFT JOIN "PublicationSource" s ON s.id = p."sourceId"`;

// The domain tables are the only source of class, activity and organizer
// favorites. Preserve native ID types until combining different directories.
function savedSource(userId: string, type: SavedItemType) {
  switch (type) {
    case "section":
      return Prisma.sql`SELECT sec."jwId" AS id, u."createdAt" AS "savedAt"
        FROM "UserSectionSubscription" u JOIN "Section" sec ON sec.id = u."sectionId"
        WHERE u."userId" = ${userId}`;
    case "event":
      return Prisma.sql`SELECT "youngId" AS id, "createdAt" AS "savedAt", "remindSignup", "remindDeadline", "remindStart"
        FROM "UserYoungEventSubscription" WHERE "userId" = ${userId}`;
    case "organizer":
      return Prisma.sql`SELECT "organizerId" AS id, "createdAt" AS "savedAt", name, "sourceId"
        FROM (${organizerFavoritesSql(userId)}) o`;
    default: {
      const key = bookmarkColumns[type].sql;
      return Prisma.sql`SELECT ${key} AS id, "savedAt" FROM "SavedItem"
        WHERE "userId" = ${userId} AND ${key} IS NOT NULL`;
    }
  }
}

function numericKey(type: SavedItemType) {
  return (
    type === "section" ||
    (type !== "event" && type !== "organizer" && bookmarkColumns[type].numeric)
  );
}

export function savedKeysSql(
  userId: string,
  type: SavedItemType,
  ids: string[],
) {
  const keys = numericKey(type)
    ? Prisma.sql`${ids}::integer[]`
    : Prisma.sql`${ids}::text[]`;
  const visible =
    type === "publication"
      ? Prisma.sql`${publicationJoins} WHERE ${publicPublicationWhereSql()}`
      : Prisma.empty;
  return Prisma.sql`
    SELECT ${type}::text AS type, b.id::text AS id,
      ${
        type === "event"
          ? Prisma.sql`jsonb_build_object(
        'remindSignup', b."remindSignup", 'remindDeadline', b."remindDeadline", 'remindStart', b."remindStart")`
          : Prisma.sql`NULL::jsonb`
      } AS reminders
    FROM unnest(${keys}) t(id)
    JOIN (${savedSource(userId, type)}) b ON b.id = t.id
    ${visible}
  `;
}

export function directoryStatesSql(userId: string, targets: SavedTarget[]) {
  const lookups: Prisma.Sql[] = [];
  for (const type of savedItemType.options) {
    const ids = [
      ...new Set(targets.filter((t) => t.type === type).map((t) => t.id)),
    ];
    if (ids.length) lookups.push(savedKeysSql(userId, type, ids));
  }
  return Prisma.join(lookups, " UNION ALL ");
}

// Fixed projections are shared. Only authorized branches with a search
// term need to build predicates with bound values.
function savedItemTargets(english: boolean) {
  const label = (table: Prisma.Sql) =>
    english
      ? Prisma.sql`COALESCE(NULLIF(${table}."nameEn", ''), ${table}."nameCn")`
      : Prisma.sql`${table}."nameCn"`;
  const course = Prisma.sql`c`;
  const sectionCourse = Prisma.sql`sc`;
  const instructor = Prisma.sql`instructor`;
  const teacher = Prisma.sql`t`;
  const department = Prisma.sql`d`;
  const teachers = Prisma.sql`
    FROM "_SectionTeachers" st
    JOIN "Teacher" instructor ON instructor.id = st."B"
    WHERE st."A" = sec.id`;

  function searchFields(...fields: Prisma.Sql[]) {
    return (literal: string) =>
      Prisma.join(
        fields.map((field) => containsSql(field, literal)),
        " OR ",
      );
  }
  const courseFields = (alias: Prisma.Sql) =>
    searchFields(
      Prisma.sql`${alias}.code`,
      Prisma.sql`${alias}."nameCn"`,
      Prisma.sql`${alias}."nameEn"`,
    );
  const byCourse = courseFields(sectionCourse);
  const bySection = searchFields(
    Prisma.sql`sec.code`,
    Prisma.sql`sem."nameCn"`,
  );
  const byInstructor = searchFields(
    Prisma.sql`instructor."nameCn"`,
    Prisma.sql`instructor."nameEn"`,
  );

  return {
    section: {
      joins: Prisma.sql`
        LEFT JOIN "Section" sec ON sec."jwId" = b."numericId"
        LEFT JOIN "Course" sc ON sc.id = sec."courseId"
        LEFT JOIN "Semester" sem ON sem.id = sec."semesterId"`,
      matches: (literal: string) => Prisma.sql`
        ${byCourse(literal)}
        OR ${bySection(literal)}
        OR EXISTS (
          SELECT 1 ${teachers}
          AND (${byInstructor(literal)})
        )`,
      labels: Prisma.sql`
        ${label(sectionCourse)} AS title,
        concat_ws(' · ',
          NULLIF(sec.code, ''),
          NULLIF((
            SELECT string_agg(${label(instructor)}, ', ' ORDER BY instructor.id)
            ${teachers}
          ), ''),
          NULLIF(sem."nameCn", '')
        ) AS subtitle`,
    },
    course: {
      joins: Prisma.sql`LEFT JOIN "Course" c ON c."jwId" = b."numericId"`,
      matches: courseFields(course),
      labels: Prisma.sql`${label(course)} AS title, c.code AS subtitle`,
    },
    teacher: {
      joins: Prisma.sql`LEFT JOIN "Teacher" t ON t.id = b."numericId"
        LEFT JOIN "Department" d ON d.id = t."departmentId"`,
      matches: searchFields(
        Prisma.sql`t."nameCn"`,
        Prisma.sql`t."nameEn"`,
        Prisma.sql`d."nameCn"`,
        Prisma.sql`d."nameEn"`,
      ),
      labels: Prisma.sql`${label(teacher)} AS title, ${label(department)} AS subtitle`,
    },
    event: {
      joins: Prisma.sql`LEFT JOIN "YoungEvent" e ON e."youngId" = b.id`,
      matches: searchFields(Prisma.sql`e.name`, Prisma.sql`e.organizer`),
      labels: Prisma.sql`e.name AS title, e.organizer AS subtitle`,
    },
    organizer: {
      joins: Prisma.empty,
      matches: searchFields(Prisma.sql`b.name`),
      labels: Prisma.sql`b.name AS title, NULL::text AS subtitle`,
    },
    publication: {
      joins: publicationJoins,
      matches: searchFields(
        Prisma.sql`p.title`,
        Prisma.sql`cr.title`,
        Prisma.sql`s.name`,
      ),
      labels: Prisma.sql`COALESCE(cr.title, p.title) AS title, s.name AS subtitle`,
    },
    room: {
      joins: Prisma.empty,
      matches: searchFields(Prisma.sql`b.id`),
      labels: Prisma.sql`b.id AS title, NULL::text AS subtitle`,
    },
  } satisfies Record<
    SavedItemType,
    {
      joins: Prisma.Sql;
      matches: (literal: string) => Prisma.Sql;
      labels: Prisma.Sql;
    }
  >;
}

const englishTargets = savedItemTargets(true);
const chineseTargets = savedItemTargets(false);

const orderBy = Prisma.sql`p."savedAt" DESC, p.type, p.id`;

export function savedPageSql(
  userId: string,
  input: SavedPageQuery,
  locale: string,
  types: readonly SavedItemType[],
  page: RowRange,
) {
  const targets = locale === "en-us" ? englishTargets : chineseTargets;
  const literal = input.search && escapeLikePattern(input.search);

  // Keep a native numeric key for the catalog joins. Search only the
  // authorized branches, and defer display joins until after pagination.
  const eligible = types.map((type) => {
    const { joins, matches } = targets[type];
    const keys = numericKey(type)
      ? Prisma.sql`b.id`
      : Prisma.sql`NULL::integer`;
    const organizer =
      type === "organizer"
        ? Prisma.sql`b.name, b."sourceId"`
        : Prisma.sql`NULL::text AS name, NULL::text AS "sourceId"`;
    const search = literal
      ? Prisma.sql`AND (${matches(literal)})`
      : Prisma.empty;
    const visibility =
      type === "publication"
        ? publicPublicationWhereSql({ type: input.publicationType })
        : Prisma.sql`true`;
    const source = Prisma.sql`SELECT b.id::text AS id, ${keys} AS "numericId", b."savedAt", ${organizer}
      FROM (${savedSource(userId, type)}) b`;
    return Prisma.sql`SELECT ${type}::text AS type, b.* FROM (${source}) b
      ${input.search || type === "publication" ? joins : Prisma.empty}
      WHERE ${visibility} ${search}`;
  });

  const details = types.map((type) => {
    const { joins, labels } = targets[type];
    return Prisma.sql`SELECT b.id, b.type, b."savedAt", ${labels},
      ${type === "organizer" ? organizerHasDetailSql("b") : Prisma.sql`true`} AS available
      FROM page_rows b ${joins} WHERE b.type = ${type}`;
  });
  return Prisma.sql`
      ${countedPageSql(Prisma.join(eligible, " UNION ALL "), orderBy, page)}
      SELECT page_total.total, p.*
      FROM page_total LEFT JOIN (${Prisma.join(details, " UNION ALL ")}) p ON true
      ORDER BY ${orderBy}
    `;
}

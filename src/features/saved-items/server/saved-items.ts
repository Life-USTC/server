import {
  publicPublicationWhere,
  publicPublicationWhereSql,
} from "@/features/publications/server/publication-public-read-service";
import { getRoomMapForValidatedCode } from "@/features/rooms/server/room-map-service";
import { Prisma } from "@/generated/prisma/client";
import { withUserDbContext, withUserDbReadSnapshot } from "@/lib/db/prisma";
import {
  buildSqlPageResponse,
  countedPageSql,
  type PageRow,
} from "@/lib/db/sql-page";
import { containsSql, escapeLikePattern } from "@/lib/db/sql-table-filter";
import { normalizePagination } from "@/lib/pagination";
import { formatShanghaiTimestamp } from "@/lib/time/shanghai-format";
import {
  type SavedItemType,
  type SavedTarget,
  savedTargetPath,
} from "../lib/saved-target";
import { type SavedItemQuery, savedItemType } from "./schema";

const targetColumns = {
  section: { column: "sectionJwId", numeric: true },
  course: { column: "courseJwId", numeric: true },
  teacher: { column: "teacherId", numeric: true },
  publication: { column: "publicationId", numeric: false },
  event: { column: "eventYoungId", numeric: false },
  room: { column: "roomCode", numeric: false },
} as const satisfies Record<
  SavedItemType,
  { column: keyof Prisma.SavedItemWhereInput; numeric: boolean }
>;

function targetKey({ type, id }: SavedTarget) {
  const { column, numeric } = targetColumns[type];
  return { [column]: numeric ? Number(id) : id };
}

function bookmarkColumn(type: SavedItemType) {
  return Prisma.raw(`b."${targetColumns[type].column}"`);
}

const publicationJoins = Prisma.sql`LEFT JOIN "Publication" p ON p.id = b."publicationId"
        LEFT JOIN "PublicationRevision" cr ON cr.id = p."currentRevisionId"
        LEFT JOIN "PublicationSource" s ON s.id = p."sourceId"`;

// Query only requested kinds. Keep bookmark columns in their native type
// so each branch can use the matching partial unique index.
function savedKeysSql(userId: string, type: SavedItemType, ids: string[]) {
  const column = bookmarkColumn(type);
  const keys = targetColumns[type].numeric
    ? Prisma.sql`${ids}::integer[]`
    : Prisma.sql`${ids}::text[]`;
  const publication = type === "publication";
  return Prisma.sql`
    SELECT ${type}::text AS type, ${column}::text AS id
    FROM unnest(${keys}) t(id)
    JOIN "SavedItem" b ON ${column} = t.id
    ${publication ? publicationJoins : Prisma.empty}
    WHERE b."userId" = ${userId}
      ${publication ? Prisma.sql`AND ${publicPublicationWhereSql()}` : Prisma.empty}
  `;
}

export function getSavedItemState(userId: string, target: SavedTarget) {
  return withUserDbContext(userId, async (tx) => {
    const rows = await tx.$queryRaw<SavedTarget[]>(
      savedKeysSql(userId, target.type, [target.id]),
    );
    return { ...target, saved: rows.length > 0 };
  });
}

/** A section can appear under several teachers. Keep the caller's order
 * and duplicates, and read both independent flags in the same statement. */
export async function directoryStates(userId: string, targets: SavedTarget[]) {
  if (!targets.length) return [];
  const lookups: Prisma.Sql[] = [];
  for (const type of savedItemType.options) {
    const ids = [
      ...new Set(targets.filter((t) => t.type === type).map((t) => t.id)),
    ];
    if (!ids.length) continue;
    lookups.push(savedKeysSql(userId, type, ids));
    if (type === "section") {
      lookups.push(Prisma.sql`
        SELECT 'joined', s."jwId"::text
        FROM unnest(${ids}::integer[]) t(id)
        JOIN "Section" s ON s."jwId" = t.id
        JOIN "UserSectionSubscription" u ON u."sectionId" = s.id
        WHERE u."userId" = ${userId}
      `);
    }
  }
  const rows = await withUserDbReadSnapshot(userId, (tx) =>
    tx.$queryRaw<{ type: SavedItemType | "joined"; id: string }[]>(
      Prisma.join(lookups, " UNION ALL "),
    ),
  );
  // IDs can overlap across directories. Only a section can also be joined.
  const found = new Set(rows.map(({ type, id }) => `${type}:${id}`));
  return targets.map(({ type, id }) => ({
    type,
    id,
    saved: found.has(`${type}:${id}`),
    joined: type === "section" && found.has(`joined:${id}`),
  }));
}

async function exists(tx: Prisma.TransactionClient, { type, id }: SavedTarget) {
  const select = { id: true };
  switch (type) {
    case "section":
      return tx.section.findUnique({ where: { jwId: Number(id) }, select });
    case "course":
      return tx.course.findUnique({ where: { jwId: Number(id) }, select });
    case "teacher":
      return tx.teacher.findUnique({ where: { id: Number(id) }, select });
    case "event":
      return tx.youngEvent.findUnique({ where: { youngId: id }, select });
    case "publication":
      return tx.publication.findFirst({
        where: { id, ...publicPublicationWhere() },
        select,
      });
    case "room":
      return true; // validated against the map outside the transaction
  }
}

/** A missing target is distinct from an already removed personal bookmark. */
export async function setSavedItem(
  userId: string,
  target: SavedTarget,
  saved: boolean,
) {
  if (saved && target.type === "room") {
    const map = await getRoomMapForValidatedCode(target.id);
    if (map.status === "unavailable") return null;
  }
  const key = { userId, ...targetKey(target) };
  try {
    return await withUserDbContext(userId, async (tx) => {
      if (saved) {
        if (!(await exists(tx, target))) return null;
        // Unique partial indexes serialize concurrent PUTs. Keep the first timestamp.
        await tx.savedItem.createMany({ data: [key], skipDuplicates: true });
      } else {
        await tx.savedItem.deleteMany({ where: key });
      }
      return { ...target, saved };
    });
  } catch (error) {
    if (
      saved &&
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2003"
    )
      return null;
    throw error;
  }
}

type SavedRow = {
  id: string;
  savedAt: Date;
  type: SavedItemType;
  publicId: string;
  title: string;
  subtitle: string | null;
};

// Each directory defines the joins, search fields and labels for a
// bookmark (b). Only fixed aliases and target columns become SQL identifiers.
function savedItemTargets(english: boolean, search?: string) {
  const label = (alias: "sc" | "c" | "t" | "d" | "instructor") => {
    const table = Prisma.raw(alias);
    return english
      ? Prisma.sql`COALESCE(NULLIF(${table}."nameEn", ''), ${table}."nameCn")`
      : Prisma.sql`${table}."nameCn"`;
  };
  const literal = escapeLikePattern(search ?? "");
  const any = (...fields: Prisma.Sql[]) =>
    Prisma.join(
      fields.map((field) => containsSql(field, literal)),
      " OR ",
    );
  const course = (name: "c" | "sc") => {
    const alias = Prisma.raw(name);
    return any(
      Prisma.sql`${alias}.code`,
      Prisma.sql`${alias}."nameCn"`,
      Prisma.sql`${alias}."nameEn"`,
    );
  };
  const teachers = Prisma.sql`
    FROM "_SectionTeachers" st JOIN "Teacher" instructor ON instructor.id = st."B"
    WHERE st."A" = sec.id`;

  return {
    section: {
      joins: Prisma.sql`LEFT JOIN "Section" sec ON sec."jwId" = b."sectionJwId"
        LEFT JOIN "Course" sc ON sc.id = sec."courseId"
        LEFT JOIN "Semester" sem ON sem.id = sec."semesterId"`,
      matches: Prisma.sql`${course("sc")} OR ${any(Prisma.sql`sec.code`, Prisma.sql`sem."nameCn"`)}
        OR EXISTS (SELECT 1 ${teachers}
          AND (${any(Prisma.sql`instructor."nameCn"`, Prisma.sql`instructor."nameEn"`)}))`,
      labels: Prisma.sql`${label("sc")} AS title, concat_ws(' · ', NULLIF(sec.code, ''),
        NULLIF((SELECT string_agg(${label("instructor")}, ', ' ORDER BY instructor.id)
          ${teachers}), ''), NULLIF(sem."nameCn", '')) AS subtitle`,
    },
    course: {
      joins: Prisma.sql`LEFT JOIN "Course" c ON c."jwId" = b."courseJwId"`,
      matches: course("c"),
      labels: Prisma.sql`${label("c")} AS title, c.code AS subtitle`,
    },
    teacher: {
      joins: Prisma.sql`LEFT JOIN "Teacher" t ON t.id = b."teacherId"
        LEFT JOIN "Department" d ON d.id = t."departmentId"`,
      matches: any(
        Prisma.sql`t."nameCn"`,
        Prisma.sql`t."nameEn"`,
        Prisma.sql`d."nameCn"`,
        Prisma.sql`d."nameEn"`,
      ),
      labels: Prisma.sql`${label("t")} AS title, ${label("d")} AS subtitle`,
    },
    event: {
      joins: Prisma.sql`LEFT JOIN "YoungEvent" e ON e."youngId" = b."eventYoungId"`,
      matches: any(Prisma.sql`e.name`, Prisma.sql`e.organizer`),
      labels: Prisma.sql`e.name AS title, e.organizer AS subtitle`,
    },
    publication: {
      joins: publicationJoins,
      matches: any(
        Prisma.sql`p.title`,
        Prisma.sql`cr.title`,
        Prisma.sql`s.name`,
      ),
      labels: Prisma.sql`COALESCE(cr.title, p.title) AS title, s.name AS subtitle`,
    },
    room: {
      joins: Prisma.empty,
      matches: any(Prisma.sql`b."roomCode"`),
      labels: Prisma.sql`b."roomCode" AS title, NULL::text AS subtitle`,
    },
  } satisfies Record<
    SavedItemType,
    { joins: Prisma.Sql; matches: Prisma.Sql; labels: Prisma.Sql }
  >;
}

const orderBy = Prisma.sql`p."savedAt" DESC, p.id`;

export function listSavedItems(
  userId: string,
  input: SavedItemQuery,
  locale = "zh-cn",
) {
  const page = normalizePagination(input);
  const targets = savedItemTargets(locale === "en-us", input.search);
  const types = input.type ? [input.type] : savedItemType.options;
  const checkArticles = types.includes("publication");

  // Only unique keys are joined before paging. A teacher match uses
  // EXISTS so several instructors still yield one section.
  const joins = input.search
    ? Prisma.join(
        types.map((type) => targets[type].joins),
        " ",
      )
    : checkArticles
      ? targets.publication.joins
      : Prisma.empty;
  const filter = input.type
    ? Prisma.sql`AND ${bookmarkColumn(input.type)} IS NOT NULL`
    : Prisma.empty;
  const visible = checkArticles
    ? Prisma.sql`AND (b."publicationId" IS NULL OR (${publicPublicationWhereSql()}))`
    : Prisma.empty;
  const match = input.search
    ? Prisma.sql`AND (${Prisma.join(
        types.map((type) => targets[type].matches),
        " OR ",
      )})`
    : Prisma.empty;
  const eligible = Prisma.sql`SELECT b.* FROM "SavedItem" b ${joins}
    WHERE b."userId" = ${userId} ${filter} ${visible} ${match}`;

  // Exactly one target per bookmark makes these branches disjoint.
  const details = types.map((type) => {
    const { joins, labels } = targets[type];
    return Prisma.sql`SELECT b.id, b."savedAt", ${type}::text AS type, ${bookmarkColumn(type)}::text AS "publicId", ${labels}
      FROM page_rows b ${joins} WHERE ${bookmarkColumn(type)} IS NOT NULL`;
  });
  return withUserDbContext(userId, async (tx) => {
    const rows = await tx.$queryRaw<PageRow<SavedRow>[]>`
      ${countedPageSql(eligible, orderBy, page)}
      SELECT page_total.total, p.*
      FROM page_total LEFT JOIN (${Prisma.join(details, " UNION ALL ")}) p ON true
      ORDER BY ${orderBy}
    `;
    return buildSqlPageResponse(rows, "id", page, (row) => {
      const target = { type: row.type, id: row.publicId };
      return {
        ...target,
        title: row.title,
        subtitle: row.subtitle || null,
        path: savedTargetPath(target),
        savedAt: formatShanghaiTimestamp(row.savedAt),
      };
    });
  });
}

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
  section: "sectionJwId",
  course: "courseJwId",
  teacher: "teacherId",
  publication: "publicationId",
  event: "eventYoungId",
  room: "roomCode",
} as const satisfies Record<SavedItemType, keyof Prisma.SavedItemWhereInput>;

function targetKey({ type, id }: SavedTarget) {
  switch (type) {
    case "section":
      return { sectionJwId: Number(id) };
    case "course":
      return { courseJwId: Number(id) };
    case "teacher":
      return { teacherId: Number(id) };
    case "event":
      return { eventYoungId: id };
    case "publication":
      return { publicationId: id };
    case "room":
      return { roomCode: id };
  }
}

// A retracted publication must disappear from personal results just as it
// disappears from the public directory. Unsave remains possible by its old ID.
function visible(): Prisma.SavedItemWhereInput {
  return {
    OR: [
      { publicationId: null },
      { publication: { is: publicPublicationWhere() } },
    ],
  };
}

export function getSavedItemState(userId: string, target: SavedTarget) {
  return withUserDbContext(userId, async (tx) => {
    const item = await tx.savedItem.findFirst({
      where: { userId, ...targetKey(target), ...visible() },
      select: { id: true },
    });
    return { ...target, saved: !!item };
  });
}

/** Page overlays use one snapshot for all visible stars, even for co-teaching. */
export function directoryStates(userId: string, targets: SavedTarget[]) {
  return withUserDbReadSnapshot(userId, async (tx) => {
    const rows = await tx.savedItem.findMany({
      where: { userId, AND: [visible(), { OR: targets.map(targetKey) }] },
    });
    const sectionIds = targets
      .filter(({ type }) => type === "section")
      .map(({ id }) => Number(id));
    const memberships = sectionIds.length
      ? await tx.userSectionSubscription.findMany({
          where: { userId, section: { jwId: { in: sectionIds } } },
          select: { section: { select: { jwId: true } } },
        })
      : [];
    const joined = new Set(
      memberships.map(({ section }) => String(section.jwId)),
    );
    return targets.map((target) => ({
      ...target,
      saved: rows.some((row) => {
        const value = row[targetColumns[target.type]];
        return value !== null && String(value) === target.id;
      }),
      joined: target.type === "section" && joined.has(target.id),
    }));
  });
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
      joins: Prisma.sql`LEFT JOIN "Publication" p ON p.id = b."publicationId"
        LEFT JOIN "PublicationRevision" cr ON cr.id = p."currentRevisionId"
        LEFT JOIN "PublicationSource" s ON s.id = p."sourceId"`,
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
  const key = (type: SavedItemType) => Prisma.raw(`b."${targetColumns[type]}"`);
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
    ? Prisma.sql`AND ${key(input.type)} IS NOT NULL`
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
    return Prisma.sql`SELECT b.id, b."savedAt", ${type}::text AS type, ${key(type)}::text AS "publicId", ${labels}
      FROM page_rows b ${joins} WHERE ${key(type)} IS NOT NULL`;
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

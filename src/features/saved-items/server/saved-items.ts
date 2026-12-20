import { publicPublicationWhere } from "@/features/publications/server/publication-public-read-service";
import { getRoomMapForValidatedCode } from "@/features/rooms/server/room-map-service";
import { Prisma } from "@/generated/prisma/client";
import { withUserDbContext, withUserDbReadSnapshot } from "@/lib/db/prisma";
import { querySnapshotPage } from "@/lib/query-pagination";
import { formatShanghaiTimestamp } from "@/lib/time/shanghai-format";
import {
  type SavedItemType,
  type SavedTarget,
  savedTargetPath,
} from "../lib/saved-target";
import type { SavedItemQuery } from "./schema";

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

const name = { nameCn: true, nameEn: true } as const;
const select = {
  savedAt: true,
  section: {
    select: {
      jwId: true,
      code: true,
      semester: { select: { nameCn: true } },
      course: { select: name },
      teachers: { select: name, orderBy: { id: "asc" } },
    },
  },
  course: { select: { jwId: true, code: true, ...name } },
  teacher: { select: { id: true, ...name, department: { select: name } } },
  event: { select: { youngId: true, name: true, organizer: true } },
  publication: {
    select: {
      id: true,
      title: true,
      currentRevision: { select: { title: true } },
      source: { select: { name: true } },
    },
  },
  roomCode: true,
} satisfies Prisma.SavedItemSelect;

type SavedRow = Prisma.SavedItemGetPayload<{ select: typeof select }>;
function summarize(row: SavedRow, english: boolean) {
  const label = (v: { nameCn: string; nameEn: string | null }) =>
    (english && v.nameEn) || v.nameCn;
  function item(
    type: SavedItemType,
    publicId: number | string,
    title: string,
    subtitle?: string | null,
  ) {
    const target = { type, id: String(publicId) };
    return {
      ...target,
      title,
      subtitle: subtitle || null,
      path: savedTargetPath(target),
      savedAt: formatShanghaiTimestamp(row.savedAt),
    };
  }
  const { section, course, teacher, event, publication, roomCode } = row;
  if (section)
    return item(
      "section",
      section.jwId,
      label(section.course),
      [
        section.code,
        section.teachers.map(label).join(", "),
        section.semester?.nameCn,
      ]
        .filter(Boolean)
        .join(" · "),
    );
  if (course) return item("course", course.jwId, label(course), course.code);
  if (teacher)
    return item(
      "teacher",
      teacher.id,
      label(teacher),
      teacher.department && label(teacher.department),
    );
  if (event) return item("event", event.youngId, event.name, event.organizer);
  if (publication?.currentRevision)
    return item(
      "publication",
      publication.id,
      publication.currentRevision.title ?? publication.title,
      publication.source.name,
    );
  if (roomCode) return item("room", roomCode, roomCode);
  throw new Error("Saved item without a visible target");
}

function matching(search: string): Prisma.SavedItemWhereInput {
  const text = {
    contains: search.replace(/[\\%_]/g, "\\$&"),
    mode: "insensitive",
  } as const;
  const named = { OR: [{ nameCn: text }, { nameEn: text }] };
  const course = { OR: [...named.OR, { code: text }] };
  return {
    OR: [
      {
        section: {
          is: {
            OR: [
              { code: text },
              { course },
              { teachers: { some: named } },
              { semester: { nameCn: text } },
            ],
          },
        },
      },
      { course: { is: course } },
      { teacher: { is: { OR: [...named.OR, { department: named }] } } },
      { event: { is: { OR: [{ name: text }, { organizer: text }] } } },
      {
        publication: {
          is: {
            OR: [
              { title: text },
              { currentRevision: { title: text } },
              { source: { name: text } },
            ],
          },
        },
      },
      { roomCode: text },
    ],
  };
}

export function listSavedItems(
  userId: string,
  input: SavedItemQuery,
  locale = "zh-cn",
) {
  const where: Prisma.SavedItemWhereInput = {
    userId,
    ...(input.type ? { [targetColumns[input.type]]: { not: null } } : {}),
    AND: [visible(), ...(input.search ? [matching(input.search)] : [])],
  };
  return withUserDbReadSnapshot(userId, async (tx) => {
    const page = await querySnapshotPage(
      input,
      (skip, take) =>
        tx.savedItem.findMany({
          where,
          select,
          orderBy: [{ savedAt: "desc" }, { id: "asc" }],
          skip,
          take,
        }),
      () => tx.savedItem.count({ where }),
    );
    return {
      ...page,
      data: page.data.map((row) => summarize(row, locale === "en-us")),
    };
  });
}

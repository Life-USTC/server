import { publicPublicationWhere } from "@/features/publications/server/publication-public-read-service";
import { getRoomMapForValidatedCode } from "@/features/rooms/server/room-map-service";
import { setUserSectionSubscriptionByJwId } from "@/features/subscriptions/server/subscriptions";
import {
  setYoungEventSubscription,
  setYoungOrganizerSubscription,
  YoungSubscriptionNotFoundError,
} from "@/features/young/server/young-subscription-service";
import { Prisma } from "@/generated/prisma/client";
import { withUserDbContext, withUserDbReadSnapshot } from "@/lib/db/prisma";
import { buildSqlPageResponse, type PageRow } from "@/lib/db/sql-page";
import { recordFavoriteChange } from "@/lib/metrics/favorite-change";
import { savedOrganizersPath } from "@/lib/navigation/directory";
import {
  type FeatureScopeRequirement,
  hasRequiredFeatureScope,
} from "@/lib/oauth/scope-registry";
import { normalizePagination } from "@/lib/pagination";
import { formatShanghaiTimestamp } from "@/lib/time/shanghai-format";
import {
  type EventReminders,
  type SavedItemType,
  type SavedTarget,
  savedTargetPath,
} from "../lib/saved-target";
import {
  type BookmarkType,
  bookmarkColumns,
  directoryStatesSql,
  savedKeysSql,
  savedPageSql,
} from "./saved-item-query";
import { type SavedItemQuery, savedItemType } from "./schema";

export function savedItemRequirement(
  type: SavedItemType,
  action: "read" | "write",
): FeatureScopeRequirement {
  const feature =
    type === "section"
      ? "workspace.subscription"
      : type === "event" || type === "organizer"
        ? "workspace.young-subscription"
        : "workspace.saved-item";
  return { feature, action };
}

// All adapters first require workspace.saved-item. Restrict mixed searches
// before counting or paging so an old grant cannot reveal a membership.
export function readableSavedTypes(
  principal:
    | { kind: "session" }
    | { kind: "oauth"; scopes: ReadonlySet<string> },
) {
  return savedItemType.options.filter(
    (type) =>
      principal.kind === "session" ||
      hasRequiredFeatureScope(
        principal.scopes,
        savedItemRequirement(type, "read"),
      ),
  );
}

export function getSavedItemState(userId: string, target: SavedTarget) {
  return withUserDbContext(userId, async (tx) => {
    const rows = await tx.$queryRaw<SavedTarget[]>(
      savedKeysSql(userId, target.type, [target.id]),
    );
    return { ...target, saved: rows.length > 0 };
  });
}

/** A section can appear under several teachers. Preserve order and duplicates. */
export async function directoryStates(userId: string, targets: SavedTarget[]) {
  if (!targets.length) return [];
  const rows = await withUserDbReadSnapshot(userId, (tx) =>
    tx.$queryRaw<(SavedTarget & { reminders: EventReminders | null })[]>(
      directoryStatesSql(userId, targets),
    ),
  );
  const found = new Map(
    rows.map((row) => [`${row.type}:${row.id}`, row.reminders]),
  );
  return targets.map(({ type, id }) => {
    const reminders = found.get(`${type}:${id}`);
    const saved = reminders !== undefined;
    // Older tabs still consume joined. It is an alias, never a second flag.
    return {
      type,
      id,
      saved,
      joined: type === "section" && saved,
      ...(reminders ? { reminders } : {}),
    };
  });
}

async function exists(
  tx: Prisma.TransactionClient,
  type: BookmarkType,
  id: string,
) {
  const select = { id: true };
  switch (type) {
    case "course":
      return tx.course.findUnique({ where: { jwId: Number(id) }, select });
    case "teacher":
      return tx.teacher.findUnique({ where: { id: Number(id) }, select });
    case "publication":
      return tx.publication.findFirst({
        where: { id, ...publicPublicationWhere() },
        select,
      });
    case "room":
      return true; // validated against the map outside the transaction
  }
}

export async function setSavedItem(
  userId: string,
  target: SavedTarget,
  saved: boolean,
) {
  const { type, id } = target;
  const state = { ...target, saved };
  // Retired classes and organizers without a current event can still be
  // saved by this owner. A retry may confirm that state but cannot create it.
  async function unavailableTarget() {
    if (!saved) return state;
    return (await getSavedItemState(userId, target)).saved ? state : null;
  }
  if (type === "section") {
    const result = await setUserSectionSubscriptionByJwId({
      userId,
      sectionJwId: Number(id),
      subscribed: saved,
    });
    return result ? state : unavailableTarget();
  }
  if (type === "event" || type === "organizer") {
    try {
      // Empty event settings apply defaults on insert and preserve opt-outs on retries.
      if (type === "event") await setYoungEventSubscription(userId, id, saved);
      else await setYoungOrganizerSubscription(userId, id, saved);
      return state;
    } catch (error) {
      if (error instanceof YoungSubscriptionNotFoundError)
        return unavailableTarget();
      throw error;
    }
  }
  if (saved && type === "room") {
    const map = await getRoomMapForValidatedCode(id);
    if (map.status === "unavailable") return null;
  }
  const { column, numeric } = bookmarkColumns[type];
  const key = { userId, [column]: numeric ? Number(id) : id };
  try {
    return await withUserDbContext(userId, async (tx) => {
      if (saved) {
        if (!(await exists(tx, type, id))) return null;
        // Unique partial indexes serialize concurrent PUTs. Keep the first timestamp.
        const added = await tx.savedItem.createMany({
          data: [key],
          skipDuplicates: true,
        });
        recordFavoriteChange(type, "add", added.count);
      } else {
        const removed = await tx.savedItem.deleteMany({ where: key });
        recordFavoriteChange(type, "remove", removed.count);
      }
      return state;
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
  available: boolean;
  title: string;
  subtitle: string | null;
};

export function listSavedItems(
  userId: string,
  input: SavedItemQuery,
  locale: string,
  allowed: readonly SavedItemType[],
) {
  const page = normalizePagination(input);
  const types = allowed.filter((type) => !input.type || type === input.type);
  if (!types.length) throw new Error("Missing saved item grant");
  const query = savedPageSql(userId, input, locale, types, page);
  return withUserDbContext(userId, async (tx) => {
    const rows = await tx.$queryRaw<PageRow<SavedRow>[]>(query);
    return buildSqlPageResponse(rows, "id", page, (row) => {
      const target = { type: row.type, id: row.id };
      return {
        ...target,
        title: row.title,
        subtitle: row.subtitle || null,
        path: row.available
          ? savedTargetPath(target)
          : `${savedOrganizersPath}&search=${encodeURIComponent(row.id)}`,
        savedAt: formatShanghaiTimestamp(row.savedAt),
      };
    });
  });
}

import { error, redirect } from "@sveltejs/kit";
import { CATALOG_WEB_MAX_PAGE } from "@/features/catalog/lib/catalog-list-query";
import { isPublicPublicationType } from "@/features/publications/server/publication-public-visibility";
import {
  listFollowedOrganizers,
  listTrackedEvents,
} from "@/features/young/server/young-activity-favorites";
import type { AppLocale } from "@/i18n/config";
import { getMessages } from "@/i18n/messages.server";
import { directoryHref } from "@/lib/navigation/directory";
import type { SavedItemType } from "../lib/saved-target";
import { listSavedItems } from "./saved-items";
import { savedItemSearchParams, savedItemType } from "./schema";

export async function loadPersonalDirectory(
  url: URL,
  owner: string,
  locale: AppLocale,
  type?: SavedItemType,
) {
  const q = url.searchParams;
  const includeOrganizers = q.get("include") === "organizers";
  const global = url.pathname === "/search";
  const key = global ? "q" : "search";
  const input = savedItemSearchParams.safeParse({
    type: global ? q.get("type") || undefined : type,
    search: q.get(key) ?? undefined,
  });
  if (
    !input.success ||
    (q.has("page") && !/^[1-9]\d*$/.test(q.get("page") ?? "")) ||
    q.getAll(key).length > 1 ||
    q.getAll("page").length > 1 ||
    (global && q.getAll("type").length > 1)
  )
    error(400, "Invalid collection query");
  const { search = "" } = input.data;
  const page = Math.min(Number(q.get("page") ?? 1), CATALOG_WEB_MAX_PAGE);
  const context = { owner, search, key, global, type: input.data.type };
  if (type === "event" || type === "organizer") {
    const copy = getMessages(locale).youngEvents.workspace;
    const selection =
      type === "organizer"
        ? ({
            layout: "organizers",
            ...(await listFollowedOrganizers(owner, page, search)),
            copy,
          } as const)
        : ({
            layout: "events",
            includeOrganizers,
            ...(await listTrackedEvents(
              owner,
              page,
              search,
              includeOrganizers,
            )),
            copy,
          } as const);
    const last = Math.max(1, selection.pagination.totalPages);
    if (page > last) redirect(303, directoryHref(url, { page: last }));
    return { ...selection, ...context };
  }
  const requestedType = q.get("type")?.trim() ?? "";
  const publicationType =
    type === "publication" && isPublicPublicationType(requestedType)
      ? requestedType
      : undefined;
  const saved = await listSavedItems(
    owner,
    { ...input.data, page, publicationType },
    locale,
    savedItemType.options,
  );
  const last = Math.max(1, saved.pagination.totalPages);
  if (page > last) redirect(303, directoryHref(url, { page: last }));
  return { ...context, ...saved, publicationType, layout: "records" as const };
}

export type PersonalDirectory = Awaited<
  ReturnType<typeof loadPersonalDirectory>
>;

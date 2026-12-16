import { redirect } from "@sveltejs/kit";
import { WORKSPACE_NOTIFICATIONS_PATH } from "@/features/workspace/lib/workspace-nav";
import { listYoungActivityFavorites } from "@/features/young/server/young-activity-favorites";
import { getMessages } from "@/i18n/messages.server";
import { buildSignInPageUrl } from "@/lib/auth/auth-routing";
import { parsePositivePage } from "@/lib/load-data-utils";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ locals, url, setHeaders }) => {
  const view = url.searchParams.get("view");
  if (view === "notifications") {
    const query = new URLSearchParams(url.searchParams);
    query.delete("view");
    redirect(
      303,
      query.size
        ? `${WORKSPACE_NOTIFICATIONS_PATH}?${query}`
        : WORKSPACE_NOTIFICATIONS_PATH,
    );
  }
  if (view === "organizers") {
    const query = new URLSearchParams(url.searchParams);
    const organizerPage = query.get("page");
    query.delete("view");
    query.delete("page");
    if (organizerPage) query.set("organizerPage", organizerPage);
    query.set("manage", "organizers");
    redirect(303, `${url.pathname}?${query}#favorite-organizers`);
  }
  const userId = locals.authUser?.id;
  if (!userId) redirect(303, buildSignInPageUrl(url.pathname + url.search));
  setHeaders({ "Cache-Control": "private, no-store" });

  const manageOrganizers = url.searchParams.get("manage") === "organizers";
  const page = parsePositivePage(url.searchParams.get("page"));
  const organizerPage = parsePositivePage(
    url.searchParams.get("organizerPage"),
  );
  const { events, organizers } = await listYoungActivityFavorites(
    userId,
    page,
    organizerPage,
  );
  const eventLast = events.pagination.totalPages;
  const organizerLast = organizers.pagination.totalPages;
  if (page > eventLast || organizerPage > organizerLast) {
    const query = new URLSearchParams(url.searchParams);
    if (page > eventLast) query.set("page", String(eventLast));
    if (organizerPage > organizerLast)
      query.set("organizerPage", String(organizerLast));
    redirect(
      303,
      `${url.pathname}?${query}${manageOrganizers ? "#favorite-organizers" : ""}`,
    );
  }

  const { common, youngEvents } = getMessages(locals.locale);
  return {
    locale: locals.locale,
    youngSubscriptionFactsLabel: null,
    userId,
    copy: youngEvents.workspace,
    endlessScroll: common.endlessScroll,
    paging: { previous: common.previous, next: common.next },
    manageOrganizers,
    events,
    organizers,
  };
};

import { redirect } from "@sveltejs/kit";
import {
  listYoungEventSubscriptions,
  listYoungOrganizerSubscriptions,
} from "@/features/young/server/young-subscription-service";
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
        ? `/workspace/notifications?${query}`
        : "/workspace/notifications",
    );
  }
  const userId = locals.authUser?.id;
  if (!userId) redirect(303, buildSignInPageUrl(url.pathname + url.search));
  setHeaders({ "Cache-Control": "private, no-store" });
  const input = {
    page: parsePositivePage(url.searchParams.get("page")),
    pageSize: 20,
  };
  const organizers =
    view === "organizers"
      ? await listYoungOrganizerSubscriptions(userId, input)
      : null;
  const events = organizers
    ? null
    : await listYoungEventSubscriptions(userId, input);
  const lastPage = Math.max(
    1,
    (organizers ?? events)?.pagination.totalPages ?? 1,
  );
  if (input.page > lastPage) {
    const query = new URLSearchParams(url.searchParams);
    query.set("page", String(lastPage));
    redirect(303, `${url.pathname}?${query}`);
  }
  const { common, youngEvents } = getMessages(locals.locale);
  return {
    locale: locals.locale,
    youngSubscriptionFactsLabel: null,
    userId,
    copy: youngEvents.workspace,
    endlessScroll: common.endlessScroll,
    events: events
      ? {
          ...events,
          data: events.data.map((row) => ({
            ...row,
            createdAt: row.createdAt.toISOString(),
          })),
        }
      : null,
    organizers: organizers
      ? {
          ...organizers,
          data: organizers.data.map((row) => ({
            ...row,
            createdAt: row.createdAt.toISOString(),
          })),
        }
      : null,
  };
};

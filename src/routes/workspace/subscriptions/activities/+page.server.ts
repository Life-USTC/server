import { redirect } from "@sveltejs/kit";
import {
  countUnreadYoungNotifications,
  listYoungNotifications,
} from "@/features/young/server/young-notification-service";
import {
  listYoungEventSubscriptions,
  listYoungOrganizerSubscriptions,
} from "@/features/young/server/young-subscription-service";
import { getMessages } from "@/i18n/messages.server";
import { buildSignInPageUrl } from "@/lib/auth/auth-routing";
import { parsePositivePage } from "@/lib/load-data-utils";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ locals, url, setHeaders }) => {
  const userId = locals.authUser?.id;
  if (!userId) redirect(303, buildSignInPageUrl(url.pathname + url.search));
  setHeaders({ "Cache-Control": "private, no-store" });
  const view = url.searchParams.get("view") ?? "events";
  const input = {
    page: parsePositivePage(url.searchParams.get("page")),
    pageSize: 20,
  };
  const notifications =
    view === "notifications"
      ? await listYoungNotifications(userId, {
          ...input,
          unread: url.searchParams.get("unread") === "true",
        })
      : null;
  const events =
    view !== "organizers" && view !== "notifications"
      ? await listYoungEventSubscriptions(userId, input)
      : null;
  const organizers =
    view === "organizers"
      ? await listYoungOrganizerSubscriptions(userId, input)
      : null;
  const result = notifications ?? events ?? organizers;
  const lastPage = Math.max(1, result?.pagination.totalPages ?? 1);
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
    unread: url.searchParams.get("unread") === "true",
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
    notifications: notifications
      ? {
          ...notifications,
          data: notifications.data.map((row) => ({
            ...row,
            createdAt: row.createdAt.toISOString(),
            readAt: row.readAt?.toISOString() ?? null,
            expiresAt: row.expiresAt?.toISOString() ?? null,
          })),
        }
      : null,
    unreadActivityNotificationsCount:
      await countUnreadYoungNotifications(userId),
  };
};

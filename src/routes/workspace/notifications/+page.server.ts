import { redirect } from "@sveltejs/kit";
import {
  countUnreadYoungNotifications,
  listYoungNotifications,
} from "@/features/young/server/young-notification-service";
import { getMessages } from "@/i18n/messages.server";
import { buildSignInPageUrl } from "@/lib/auth/auth-routing";
import { withUserDbContext } from "@/lib/db/prisma";
import { parsePositivePage } from "@/lib/load-data-utils";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ locals, url, setHeaders }) => {
  setHeaders({ "Cache-Control": "private, no-store" });
  const userId = locals.authUser?.id;
  if (!userId) redirect(303, buildSignInPageUrl(url.pathname + url.search));
  const unread = url.searchParams.get("unread") === "true";
  const now = new Date();
  const input = {
    page: parsePositivePage(url.searchParams.get("page")),
    pageSize: 20,
    unread,
  };
  const result = await listYoungNotifications(userId, input, now);
  const lastPage = Math.max(1, result.pagination.totalPages);
  if (input.page > lastPage) {
    const query = new URLSearchParams(url.searchParams);
    query.set("page", String(lastPage));
    redirect(303, `${url.pathname}?${query}`);
  }

  // Use one bounded query for the context of all events on this page.
  const ids = [
    ...new Set(
      result.data.flatMap((row) => (row.youngId ? [row.youngId] : [])),
    ),
  ];
  const [events, unreadActivityNotificationsCount] = await Promise.all([
    ids.length
      ? withUserDbContext(userId, (tx) =>
          tx.youngEvent.findMany({
            where: { youngId: { in: ids }, sourceMissing: false },
            select: {
              youngId: true,
              applyStartAt: true,
              applyEndAt: true,
              startAt: true,
              location: true,
            },
          }),
        )
      : [],
    countUnreadYoungNotifications(userId, now),
  ]);
  const eventById = new Map(events.map((event) => [event.youngId, event]));
  const { common, inbox, youngEvents } = getMessages(locals.locale);
  return {
    locale: locals.locale,
    userId,
    unread,
    unreadActivityNotificationsCount,
    copy: inbox,
    activityCopy: {
      kinds: youngEvents.workspace.notificationKinds,
      notificationDescriptions: youngEvents.workspace.notificationDescriptions,
      digestPrefix: youngEvents.workspace.digestPrefix,
      digestPrefixOne: youngEvents.workspace.digestPrefixOne,
      sourceUnavailableDescription:
        youngEvents.workspace.sourceUnavailableDescription,
    },
    endlessScroll: common.endlessScroll,
    notifications: {
      ...result,
      data: result.data.map(({ expiresAt: _, ...row }) => {
        const event = row.youngId ? eventById.get(row.youngId) : undefined;
        const eventTime =
          row.kind === "signup_open"
            ? event?.applyStartAt
            : row.kind === "signup_deadline"
              ? event?.applyEndAt
              : event?.startAt;
        return {
          ...row,
          createdAt: row.createdAt.toISOString(),
          readAt: row.readAt?.toISOString() ?? null,
          eventTime: eventTime?.toISOString() ?? null,
          location: event?.location ?? null,
        };
      }),
    },
  };
};

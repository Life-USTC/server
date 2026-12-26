import type { ServerLoadEvent } from "@sveltejs/kit";
import { redirect } from "@sveltejs/kit";
import { listNoticeKeywords } from "@/features/workspace/server/notice-keywords";
import {
  listNotificationPreferences,
  listWorkspaceReminders,
} from "@/features/workspace/server/reminder-settings";
import {
  countUnreadWorkspaceNotifications,
  readWorkspaceInbox,
} from "@/features/workspace/server/workspace-notification-service";
import { getMessages } from "@/i18n/messages.server";
import { noticeKeyword } from "@/lib/api/schemas/notice-keywords";
import { buildSignInPageUrl } from "@/lib/auth/auth-routing";
import { parsePositivePage } from "@/lib/load-data-utils";
import { buildPaginatedResponse } from "@/lib/pagination";
import { watchList } from "./campus-watches";

export async function loadInbox({
  locals,
  url,
  setHeaders,
}: Pick<ServerLoadEvent, "locals" | "url" | "setHeaders">) {
  setHeaders({ "Cache-Control": "private, no-store" });
  const userId = locals.authUser?.id;
  if (!userId) redirect(303, buildSignInPageUrl(url.pathname + url.search));
  const view = url.searchParams.get("view");
  if (
    url.pathname === "/workspace/notifications" &&
    (view === "recurring" || view === "keywords")
  ) {
    const target =
      view === "recurring"
        ? "/workspace/reminders"
        : "/workspace/notice-keywords";
    const query = new URLSearchParams(url.search);
    query.delete("view");
    redirect(308, query.size ? `${target}?${query.toString()}` : target);
  }
  const recurring = url.pathname === "/workspace/reminders";
  const subscriptions =
    url.pathname === "/workspace/notice-keywords"
      ? await listNoticeKeywords(userId)
      : null;
  const watches =
    url.pathname === "/workspace/campus"
      ? await watchList(userId, url.searchParams.get("occurrence"))
      : null;
  const unread =
    !recurring &&
    !subscriptions &&
    !watches &&
    url.searchParams.get("unread") === "true";
  const now = new Date();
  const input = {
    page: parsePositivePage(url.searchParams.get("page")),
    pageSize: 20,
    unread,
  };
  const reminders = recurring
    ? await listWorkspaceReminders(userId, input)
    : null;
  const preferences = recurring
    ? (await listNotificationPreferences(userId)).channels
    : [];
  const feed =
    reminders || subscriptions || watches
      ? null
      : await readWorkspaceInbox(
          userId,
          {
            ...input,
            includePersonal: true,
            includeKeywords: true,
            includeWatches: true,
            includeUnreadCount: true,
          },
          now,
        );
  const result = feed?.page ?? buildPaginatedResponse<never>([], 1, 20, 0);
  const lastPage = Math.max(1, (reminders ?? result).pagination.totalPages);
  if (input.page > lastPage) {
    const query = new URLSearchParams(url.searchParams);
    query.set("page", String(lastPage));
    redirect(303, `${url.pathname}?${query}`);
  }

  const unreadActivityNotificationsCount =
    feed?.unreadCount ?? (await countUnreadWorkspaceNotifications(userId, now));
  const { common, inbox, youngEvents } = getMessages(locals.locale);
  return {
    locale: locals.locale,
    userId,
    unread,
    unreadActivityNotificationsCount,
    reminders,
    subscriptions,
    watches,
    suggestedKeyword: subscriptions
      ? (noticeKeyword.safeParse(url.searchParams.get("keyword")).data ?? "")
      : "",
    recurringInbox: preferences.some(
      (row) => row.channel === "inbox" && row.categories.includes("recurring"),
    ),
    recurringQQ: preferences.some(
      (row) => row.channel === "qq" && row.categories.includes("recurring"),
    ),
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
      data: result.data.map(
        ({
          expiresAt: _,
          startsAt,
          endsAt: _end,
          coveredAt: _covered,
          sourceId: _source,
          roomCode: _code,
          ...row
        }) => {
          return {
            ...row,
            createdAt: row.createdAt.toISOString(),
            readAt: row.readAt?.toISOString() ?? null,
            eventTime: row.youngId ? (startsAt?.toISOString() ?? null) : null,
            location: row.youngId ? row.location : null,
          };
        },
      ),
    },
  };
}

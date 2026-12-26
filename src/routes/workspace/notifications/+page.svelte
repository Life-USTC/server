<script lang="ts">
import SettingsIcon from "@lucide/svelte/icons/settings";
import { toast } from "@ui-sdk/svelte/toast";
import { onDestroy, tick } from "svelte";
import CollectionPage from "#lib/components/CollectionPage.svelte";
import EmptyState from "#lib/components/EmptyState.svelte";
import EndlessScroll from "#lib/components/EndlessScroll.svelte";
import FilterToolbar from "#lib/components/FilterToolbar.svelte";
import { Button } from "#lib/components/ui/button/index.js";
import { modelIcons } from "#lib/model-icons.js";
import CampusWatches from "@/features/workspace/components/CampusWatches.svelte";
import NoticeKeywords from "@/features/workspace/components/NoticeKeywords.svelte";
import ReminderManager from "@/features/workspace/components/ReminderManager.svelte";
import { WORKSPACE_NOTIFICATIONS_PATH } from "@/features/workspace/lib/workspace-nav";
import { youngDateTime } from "@/features/young/lib/young-event-display";
import { youngNotificationDescription } from "@/features/young/lib/young-notification-display";
import { viewerHeaders } from "@/lib/api/expected-viewer";
import { workspaceNotificationReadSchema } from "@/lib/api/schemas/workspace-notifications";
import type { Reminder } from "@/lib/api/schemas/workspace-reminders";
import { createEndlessList } from "@/lib/navigation/endless-list.svelte";
import { getShellViewer } from "@/lib/shell/shell-viewer";
import { browser } from "$app/env";
import { invalidateAll } from "$app/navigation";
import { page } from "$app/state";
import type { PageData } from "./$types";

let { data }: { data: PageData } = $props();
const copy = $derived(data.copy);
const shellViewer = getShellViewer();
const viewerId = $derived($shellViewer.viewer?.id);
const readable = $derived(
  !browser || (viewerId === data.userId && $shellViewer.status === "ready"),
);
type Notice = PageData["notifications"]["data"][number];
const feed = createEndlessList<PageData, Notice | Reminder>({
  source: () => {
    void readable;
    return data;
  },
  select: ({ notifications, reminders }) => {
    const { data: items, pagination } = reminders ?? notifications;
    return { items, page: pagination.page, totalPages: pagination.totalPages };
  },
  key: (row) => row.id,
  pageHref: (next) => {
    const query = new URLSearchParams(page.url.search);
    query.set("page", String(next));
    return `${page.url.pathname}?${query}`;
  },
});

let readRequest = $state.raw<{ id: string; owner: string } | null>(null);
let destroyed = false;
onDestroy(() => {
  destroyed = true;
});
const readOwner = $derived(`${data.userId}:${data.locale}`);
const reading = $derived(readRequest?.owner === readOwner);
let noticeList: HTMLUListElement | undefined;
let filterNav: HTMLElement | undefined;

function trackNotices(element: HTMLUListElement) {
  noticeList = element;
  return () => {
    noticeList = undefined;
  };
}

function trackFilters(element: HTMLElement) {
  filterNav = element;
  return () => {
    filterNav = undefined;
  };
}

function isOrganizerAnnouncement(notice: Notice) {
  return notice.kind === "organizer_digest" && notice.youngId != null;
}

function kindLabel(notice: Notice) {
  if (isOrganizerAnnouncement(notice)) return copy.newActivity;
  const kind = copy.campusKinds[notice.kind as keyof typeof copy.campusKinds];
  if (kind) return kind;
  return (
    data.activityCopy.kinds[
      notice.kind as keyof typeof data.activityCopy.kinds
    ] ?? copy.activity
  );
}

function description(notice: Notice) {
  if (notice.bodyEn != null)
    return data.locale === "zh-cn" ? notice.body : notice.bodyEn;
  if (isOrganizerAnnouncement(notice)) {
    return copy.newFromOrganizer.replace("{organizers}", () => notice.body);
  }
  return youngNotificationDescription(notice, data.activityCopy, data.locale);
}

function timeLabel(kind: string) {
  if (kind === "signup_open") return copy.registrationOpens;
  if (kind === "signup_deadline") return copy.registrationEnds;
  if (kind === "event_changed") return copy.currentStart;
  return copy.eventStarts;
}

async function markRead(id: string, button: HTMLElement) {
  if (reading) return;
  const request = { id, owner: readOwner };
  const current = () =>
    !destroyed &&
    readRequest === request &&
    request.owner === readOwner &&
    readable;
  const wasFocused = document.activeElement === button;
  readRequest = request;
  try {
    const response = await fetch(
      `/api/workspace/notifications/${encodeURIComponent(id)}/read`,
      { method: "POST", headers: viewerHeaders(data.userId) },
    );
    if (!response.ok) throw new Error("Could not mark notification as read");
    const result = workspaceNotificationReadSchema.parse(await response.json());
    if (result.id !== id || !result.success)
      throw new Error("Unexpected read result");
    if (!current()) return;
    await invalidateAll();
    await tick();
    if (current() && wasFocused && document.activeElement === document.body) {
      const sameNotice = noticeList?.querySelector<HTMLAnchorElement>(
        `[data-record-id="${CSS.escape(id)}"] h2 a`,
      );
      const nextNotice = noticeList?.querySelector<HTMLAnchorElement>("h2 a");
      const activeFilter = filterNav?.querySelector<HTMLAnchorElement>(
        'a[aria-current="page"]',
      );
      (sameNotice ?? nextNotice ?? activeFilter)?.focus();
    }
  } catch {
    if (current()) toast.error(copy.readFailed);
  } finally {
    if (readRequest === request) {
      readRequest = null;
      // A failed read leaves the button in place. Re-enable its keyboard target
      // if disabling it moved focus away.
      if (wasFocused && button.isConnected) {
        await tick();
        if (
          !destroyed &&
          readable &&
          request.owner === readOwner &&
          readRequest == null &&
          button.isConnected &&
          document.activeElement === document.body
        ) {
          button.focus();
        }
      }
    }
  }
}
</script>

<svelte:head><title>{copy.title} - Life@USTC</title></svelte:head>

{#snippet paginationFooter()}
  <EndlessScroll state={feed} labels={data.endlessScroll} />
{/snippet}

{#snippet filters()}
  <FilterToolbar>
    {#snippet primary()}
      <nav {@attach trackFilters} class="flex min-w-0 flex-1 flex-wrap gap-2 max-md:[&>a]:px-3" aria-label={copy.filter}>
        <Button href={WORKSPACE_NOTIFICATIONS_PATH} variant={data.unread || data.reminders || data.subscriptions || data.watches ? "outline" : "secondary"} aria-current={data.unread || data.reminders || data.subscriptions || data.watches ? undefined : "page"}>{copy.all}</Button>
        <Button href={`${WORKSPACE_NOTIFICATIONS_PATH}?unread=true`} variant={data.unread ? "secondary" : "outline"} aria-current={data.unread ? "page" : undefined}>{copy.unread}</Button>
        <Button class="max-w-full whitespace-normal" href="/workspace/reminders" variant={data.reminders ? "secondary" : "outline"} aria-current={data.reminders ? "page" : undefined}>{copy.reminders.title}</Button>
        <Button class="max-w-full whitespace-normal" href="/workspace/notice-keywords" variant={data.subscriptions ? "secondary" : "outline"} aria-current={data.subscriptions ? "page" : undefined}>{copy.keywords.title}</Button>
        <Button class="max-w-full whitespace-normal" href="/workspace/campus" variant={data.watches ? "secondary" : "outline"} aria-current={data.watches ? "page" : undefined}>{copy.watches.title}</Button>
      </nav>
      <Button class="ml-auto" href="/account/settings/preferences#notifications" size="icon" variant="ghost" aria-label={copy.reminders.settings} title={copy.reminders.settings}>
        <SettingsIcon aria-hidden="true" />
      </Button>
    {/snippet}
  </FilterToolbar>
{/snippet}

{#if readable}
  <CollectionPage title={copy.title} toolbar={filters} width="content" footer={feed.hasMore ? paginationFooter : undefined}>
    {#if data.watches}
      <CampusWatches userId={data.userId} copy={copy.watches} watches={data.watches}/>
    {:else if data.subscriptions}
      {#key readOwner + ":" + data.suggestedKeyword}
        <NoticeKeywords userId={data.userId} copy={copy.keywords} items={data.subscriptions.keywords} suggested={data.suggestedKeyword} />
      {/key}
    {:else if data.reminders}
      {#key readOwner}
        <ReminderManager userId={data.userId} copy={copy.reminders} locale={data.locale}
          items={feed.items.filter((item):item is Reminder=>"frequency" in item)}
          inbox={data.recurringInbox} qq={data.recurringQQ}/>
      {/key}
    {:else if feed.items.length === 0}
      <EmptyState variant="results" title={data.unread ? copy.noUnread : copy.empty} />
    {:else}
      <ul {@attach trackNotices} class="divide-y">
        {#each feed.items.filter((item):item is Notice=>"kind" in item) as notice (notice.id)}
          {@const href = notice.href}
          {@const text = description(notice)}
          {@const lines = text.split("\n")}
          {@const eventTime = youngDateTime(notice.eventTime)}
          <li class="grid min-w-0 gap-2 py-4 first:pt-0 last:pb-0 [overflow-wrap:anywhere]" data-record-id={notice.id}>
            <div class="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
              <span class="inline-flex items-center gap-1.5">
                <modelIcons.notification class="size-4 shrink-0" aria-hidden="true" />
                {kindLabel(notice)}
              </span>
              <time datetime={notice.createdAt}>{youngDateTime(notice.createdAt)}</time>
              {#if !notice.readAt}
                <span class="inline-flex items-center gap-1.5 font-medium text-foreground">
                  <span class="size-2 rounded-full bg-primary" aria-hidden="true"></span>
                  {copy.unread}
                </span>
              {/if}
            </div>
            <h2 class="text-balance text-base font-semibold leading-snug">
              {#if href}
                <a {href} class="hover:underline underline-offset-4">{notice.title}</a>
              {:else}
                {notice.title}
              {/if}
            </h2>
            {#if notice.kind === "schedule_changed" && lines.length > 5}
              <details class="group text-sm leading-relaxed">
                <summary class="w-fit cursor-pointer font-medium underline-offset-4 hover:underline">
                  <span class="group-open:hidden">{copy.showAll}</span>
                  <span class="hidden group-open:inline">{copy.showLess}</span>
                </summary>
                <p class="mt-2 whitespace-pre-line text-muted-foreground">{text}</p>
              </details>
            {:else}
              <p class="whitespace-pre-line text-pretty text-sm leading-relaxed text-muted-foreground">{text}</p>
            {/if}
            {#if eventTime || notice.location}
              <dl class="grid gap-1 text-sm sm:flex sm:flex-wrap sm:gap-x-5">
                {#if eventTime && notice.eventTime}
                  <div class="flex flex-wrap gap-x-2">
                    <dt class="text-muted-foreground">{timeLabel(notice.kind)}</dt>
                    <dd><time datetime={notice.eventTime}>{eventTime}</time></dd>
                  </div>
                {/if}
                {#if notice.location}
                  <div class="flex flex-wrap gap-x-2">
                    <dt class="text-muted-foreground">{notice.kind === "event_changed" ? copy.currentLocation : copy.location}</dt>
                    <dd>{notice.location}</dd>
                  </div>
                {/if}
              </dl>
            {/if}
            {#if !notice.readAt}
              <Button variant="outline" size="sm" class="w-fit" disabled={reading} aria-busy={reading && readRequest?.id === notice.id} onclick={(event) => markRead(notice.id, event.currentTarget)}>{copy.markRead}</Button>
            {/if}
          </li>
        {/each}
      </ul>
    {/if}
  </CollectionPage>
{/if}

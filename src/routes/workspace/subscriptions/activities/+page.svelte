<script lang="ts">
import CollectionPage from "#lib/components/CollectionPage.svelte";
import EmptyState from "#lib/components/EmptyState.svelte";
import EndlessScroll from "#lib/components/EndlessScroll.svelte";
import { Button } from "#lib/components/ui/button/index.js";
import * as Item from "#lib/components/ui/item/index.js";
import YoungSubscriptionControl from "@/features/young/components/YoungSubscriptionControl.svelte";
import { youngDateTime } from "@/features/young/lib/young-event-display";
import { createEndlessList } from "@/lib/navigation/endless-list.svelte";
import { getShellViewer } from "@/lib/shell/shell-viewer";
import { browser } from "$app/env";
import { page } from "$app/state";
import type { PageData } from "./$types";

let { data }: { data: PageData } = $props();
const copy = $derived(data.copy);
const title = $derived(data.organizers ? copy.organizers : copy.events);
const shellViewer = getShellViewer();
const ownerId = $derived($shellViewer.viewer?.id ?? "");
const readEpoch = $derived(
  ownerId && ownerId === data.userId && $shellViewer.status === "ready"
    ? `${ownerId}:${data.locale}`
    : "",
);
const readable = $derived(!browser || Boolean(readEpoch));
type EventRow = NonNullable<PageData["events"]>["data"][number];
type OrganizerRow = NonNullable<PageData["organizers"]>["data"][number];
type Favorite = EventRow | OrganizerRow;
function favoriteKey(row: Favorite) {
  return "youngId" in row
    ? `event:${row.youngId}`
    : `organizer:${row.organizerId}`;
}

const feed = createEndlessList<PageData, Favorite>({
  source: () => {
    void readEpoch;
    return data;
  },
  select: (value) => {
    const result = value.events ?? value.organizers;
    return {
      items: result?.data ?? [],
      page: result?.pagination.page ?? 1,
      totalPages: result?.pagination.totalPages ?? 1,
    };
  },
  key: favoriteKey,
  pageHref: (next) => {
    const query = new URLSearchParams(page.url.search);
    query.set("page", String(next));
    return `${page.url.pathname}?${query}`;
  },
});
</script>

<svelte:head><title>{title} - Life@USTC</title></svelte:head>

{#snippet paginationFooter()}
  <EndlessScroll state={feed} labels={data.endlessScroll} />
{/snippet}

{#if readable}
  <CollectionPage {title} footer={feed.hasMore ? paginationFooter : undefined}>
    {#if feed.items.length === 0}
      <EmptyState variant="results" title={data.organizers ? copy.emptyOrganizers : copy.emptyEvents}>
        <Button
          href={data.organizers ? "/catalog/young-events/organizers" : "/catalog/young-events"}
          variant="outline"
        >{data.organizers ? copy.browseOrganizers : copy.browseActivities}</Button>
      </EmptyState>
    {:else}
      <Item.Group class="gap-3">
        {#each feed.items as row (favoriteKey(row))}
          {#if "youngId" in row}
            <Item.Root variant="outline" data-record-id={row.youngId}>
              <Item.Content class="gap-3">
                <a
                  class="font-medium underline-offset-4 hover:underline [overflow-wrap:anywhere]"
                  href={`/catalog/young-events/${encodeURIComponent(row.youngId)}`}
                >{row.event.name}</a>
                <p class="text-sm text-muted-foreground [overflow-wrap:anywhere]">
                  {youngDateTime(row.event.startAt) ?? copy.unknown}{row.event.location ? ` · ${row.event.location}` : ""}
                </p>
                <YoungSubscriptionControl id={row.youngId} {copy} initialState={{ ...row, subscribed: true }} />
              </Item.Content>
            </Item.Root>
          {:else}
            <Item.Root variant="outline" data-record-id={row.organizerId}>
              <Item.Content class="gap-3">
                <a
                  class="font-medium underline-offset-4 hover:underline [overflow-wrap:anywhere]"
                  href={`/catalog/young-events/organizers/${encodeURIComponent(row.organizerId)}`}
                >{row.organizer.name}</a>
                <YoungSubscriptionControl id={row.organizerId} kind="organizers" {copy} initialState={{ subscribed: true }} />
              </Item.Content>
            </Item.Root>
          {/if}
        {/each}
      </Item.Group>
    {/if}
  </CollectionPage>
{/if}

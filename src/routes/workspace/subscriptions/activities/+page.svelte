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
import { formatMessage } from "@/shared/lib/format-message";
import { browser } from "$app/env";
import { page } from "$app/state";
import type { PageData } from "./$types";

let { data }: { data: PageData } = $props();
const copy = $derived(data.copy);
const shellViewer = getShellViewer();
const ownerId = $derived($shellViewer.viewer?.id ?? "");
const readEpoch = $derived(
  ownerId && ownerId === data.userId && $shellViewer.status === "ready"
    ? `${ownerId}:${data.locale}`
    : "",
);
const readable = $derived(!browser || Boolean(readEpoch));
const organizersPage = $derived(data.organizers.pagination);
const organizerNames = $derived(new Intl.ListFormat(data.locale));
const favoriteState = { subscribed: true };
type EventRow = PageData["events"]["data"][number];

const feed = createEndlessList<PageData, EventRow>({
  source: () => {
    void readEpoch;
    return data;
  },
  select: ({ events }) => ({
    items: events.data,
    page: events.pagination.page,
    totalPages: events.pagination.totalPages,
  }),
  key: (row) => row.youngId,
  pageHref: (next) => {
    const query = new URLSearchParams(page.url.search);
    query.set("page", String(next));
    return `${page.url.pathname}?${query}`;
  },
});

function organizerPageHref(next: number) {
  const query = new URLSearchParams(page.url.search);
  query.set("manage", "organizers");
  query.set("organizerPage", String(next));
  return `${page.url.pathname}?${query}#favorite-organizers`;
}
</script>

<svelte:head><title>{copy.manage} - Life@USTC</title></svelte:head>

{#snippet organizerManager()}
  <details
    class="min-w-0 scroll-mt-20 rounded-lg border px-4 py-3"
    id="favorite-organizers"
    open={data.manageOrganizers}
  >
    <summary class="cursor-pointer rounded-sm font-medium focus-visible:ring-2 focus-visible:ring-ring [overflow-wrap:anywhere]">
      {copy.manageOrganizers}
    </summary>
    <div class="mt-3 grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3">
      {#if data.organizers.data.length === 0}
        <p class="text-sm text-muted-foreground">{copy.emptyOrganizers}</p>
      {:else}
        <Item.Group role="list" class="gap-2" aria-label={copy.organizers}>
          {#each data.organizers.data as row (row.organizerId)}
            <Item.Root role="listitem" variant="outline">
              <Item.Content class="min-w-0 gap-2">
                {#if row.hasDetail}
                  <a
                    class="font-medium underline-offset-4 hover:underline [overflow-wrap:anywhere]"
                    href={`/catalog/young-events/organizers/${encodeURIComponent(row.organizerId)}`}
                  >{row.name}</a>
                {:else}
                  <p class="font-medium [overflow-wrap:anywhere]">{row.name}</p>
                {/if}
                <div class="min-w-0 self-start">
                  <YoungSubscriptionControl id={row.organizerId} kind="organizers" {copy} initialState={favoriteState} compact />
                </div>
              </Item.Content>
            </Item.Root>
          {/each}
        </Item.Group>
      {/if}
      {#if organizersPage.totalPages > 1}
        <nav class="flex flex-wrap gap-2" aria-label={copy.organizers}>
          {#if organizersPage.page > 1}
            <Button variant="outline" size="sm" href={organizerPageHref(organizersPage.page - 1)}>{data.paging.previous}</Button>
          {/if}
          {#if organizersPage.page < organizersPage.totalPages}
            <Button variant="outline" size="sm" href={organizerPageHref(organizersPage.page + 1)}>{data.paging.next}</Button>
          {/if}
        </nav>
      {/if}
      <div>
        <Button href="/catalog/young-events/organizers" variant="outline" size="sm">{copy.browseOrganizers}</Button>
      </div>
    </div>
  </details>
{/snippet}

{#snippet paginationFooter()}
  <EndlessScroll state={feed} labels={data.endlessScroll} />
{/snippet}

{#if readable}
  <CollectionPage
    title={copy.manage}
    class="activity-favorites"
    toolbar={organizerManager}
    footer={feed.hasMore ? paginationFooter : undefined}
  >
    {#if feed.items.length === 0}
      <EmptyState variant="results" title={copy.emptyEvents}>
        <Button href="/catalog/young-events" variant="outline">{copy.browseActivities}</Button>
      </EmptyState>
    {:else}
      <Item.Group role="list" class="min-w-0 gap-3">
        {#each feed.items as row (row.youngId)}
          <Item.Root role="listitem" variant="outline" data-record-id={row.youngId}>
            <Item.Content class="min-w-0 gap-3">
              <a
                class="font-medium underline-offset-4 hover:underline [overflow-wrap:anywhere]"
                href={`/catalog/young-events/${encodeURIComponent(row.youngId)}`}
              >{row.name}</a>
              <p class="text-sm text-muted-foreground [overflow-wrap:anywhere]">
                {youngDateTime(row.startAt) ?? copy.unknown}{row.location ? ` · ${row.location}` : ""}
              </p>
              {#if row.organizerNames.length}
                <p class="text-sm text-muted-foreground [overflow-wrap:anywhere]">
                  {formatMessage(copy.organizerFavoriteReason, { names: organizerNames.format(row.organizerNames) })}
                  {#if row.directFavorite}<span class="block">{copy.directFavoriteReason}</span>{/if}
                </p>
              {/if}
              {#if row.directFavorite}
                <YoungSubscriptionControl id={row.youngId} {copy} initialState={{ ...row.directFavorite, subscribed: true }} />
              {/if}
            </Item.Content>
          </Item.Root>
        {/each}
      </Item.Group>
    {/if}
  </CollectionPage>
{/if}

<style>
  :global(.activity-favorites [data-slot="button"]) {
    max-width: 100%;
    white-space: normal;
    overflow-wrap: anywhere;
  }
</style>

<script lang="ts">
import RotateCcw from "@lucide/svelte/icons/rotate-ccw";
import CollectionEmpty from "#lib/components/CollectionEmpty.svelte";
import CollectionPage from "#lib/components/CollectionPage.svelte";
import SearchField from "#lib/components/SearchField.svelte";
import { Button } from "#lib/components/ui/button/index.js";
import { NativeSelect } from "#lib/components/ui/native-select/index.js";
import CampusEntry from "@/features/agent/components/CampusEntry.svelte";
import { kinds, timelineHref, views } from "@/features/agent/lib/timeline";
import type { PageProps } from "./$types";

let { data }: PageProps = $props();
const c = $derived(data.copy);
const filters = $derived(data.filters);
const from = $derived(timelineHref(filters));
const options = $derived([
  { value: "all", label: c.kind.all },
  ...kinds.map((value) => ({ value, label: c.kind[value] })),
]);
</script>

<svelte:head><title>{c.title} · Life@USTC</title></svelte:head>
<CollectionPage title={c.title} width="content">
  {#snippet titleExtra()}
    <span class="ms-3 inline-block text-sm font-normal tracking-normal text-muted-foreground">{c.description}</span>
  {/snippet}
  {#snippet toolbar()}
    <div class="grid min-w-0 items-center gap-2 lg:flex lg:justify-between lg:gap-6">
      <nav class="flex min-w-0 flex-wrap items-center gap-1" aria-label={c.when}>
        {#each views as view (view)}
          <Button
            size="sm"
            class="max-md:flex-1 max-md:px-1"
            variant={filters.view === view ? "default" : "ghost"}
            aria-current={filters.view === view ? "page" : undefined}
            href={timelineHref({ ...filters, view, page: 1 })}
          >
            {c.view[view]}
          </Button>
        {/each}
      </nav>
      <form class="flex min-w-0 flex-wrap items-center gap-2 lg:flex-1 lg:justify-end" action="/news/campus" method="GET">
        <input type="hidden" name="view" value={filters.view} />
        <div class="min-w-0 grow basis-32 lg:max-w-sm">
          <SearchField
            id="item-query"
            name="query"
            label={c.search}
            placeholder={c.placeholder}
            maxlength={100}
            value={filters.query}
          />
        </div>
        <div class="flex min-w-0 flex-wrap items-center gap-2">
          <NativeSelect class="max-w-full" name="kind" aria-label={c.filter} {options} value={filters.kind} />
          <Button type="submit" class="max-md:px-2">{c.search}</Button>
          {#if filters.query || filters.kind !== "all"}
            <Button size="icon" aria-label={c.reset} title={c.reset} variant="ghost" href={timelineHref({ view: filters.view })}>
              <RotateCcw aria-hidden="true" />
            </Button>
          {/if}
        </div>
      </form>
    </div>
  {/snippet}
  {#if data.items.length}
    <ul class="record-list" aria-label={c.title}>
      {#each data.items as item (item.occurrence)}
        <li class="record-row py-5"><CampusEntry {item} {c} {from} /></li>
      {/each}
    </ul>
  {:else}
    <CollectionEmpty title={c.empty}>
      {#if filters.view !== "all"}<Button
          href={timelineHref({ ...filters, view: "all", page: 1 })}
          variant="outline"
        >
          {c.more}
        </Button>{/if}
      <Button href="/news" variant="outline">{c.news}</Button>
    </CollectionEmpty>
  {/if}
  {#snippet footer()}
    <div class="flex gap-2">
      {#if filters.page > 1}<Button
          variant="outline"
          href={timelineHref({ ...filters, page: filters.page - 1 })}
        >
          {c.previous}
        </Button>{/if}
      {#if data.next}<Button
          variant="outline"
          href={timelineHref({ ...filters, page: filters.page + 1 })}
        >
          {c.next}
        </Button>{/if}
    </div>
  {/snippet}
</CollectionPage>

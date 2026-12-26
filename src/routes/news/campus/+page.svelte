<script lang="ts">
import CollectionEmpty from "#lib/components/CollectionEmpty.svelte";
import CollectionPage from "#lib/components/CollectionPage.svelte";
import PageSectionNav from "#lib/components/PageSectionNav.svelte";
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
<CollectionPage title={c.title} description={c.description} width="content">
  {#snippet toolbar()}
    <PageSectionNav
      ariaLabel={c.when}
      items={views.map((view) => ({
        href: timelineHref({ ...filters, view, page: 1 }),
        label: c.view[view],
        current: filters.view === view,
      }))}
    />
    <form class="flex flex-wrap items-center gap-2" action="/news/campus" method="GET">
      <input type="hidden" name="view" value={filters.view} />
      <div class="min-w-0 basis-full sm:flex-1">
        <SearchField
          id="item-query"
          name="query"
          label={c.search}
          placeholder={c.placeholder}
          maxlength={100}
          value={filters.query}
        />
      </div>
      <NativeSelect name="kind" aria-label={c.filter} {options} value={filters.kind} />
      <Button type="submit">{c.search}</Button>
      {#if filters.query || filters.kind !== "all" || filters.view !== "upcoming"}<Button
          variant="ghost"
          href="/news/campus"
        >
          {c.reset}
        </Button>{/if}
    </form>
  {/snippet}
  {#if data.items.length}
    <ul class="record-list" aria-label={c.title}>
      {#each data.items as item (item.occurrence)}
        <li class="record-row"><CampusEntry {item} {c} {from} /></li>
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

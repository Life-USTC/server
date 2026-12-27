<script lang="ts">
import CollectionPage from "#lib/components/CollectionPage.svelte";
import EndlessScroll from "#lib/components/EndlessScroll.svelte";
import PageHeader from "#lib/components/PageHeader.svelte";
import PlaceLink from "@/features/campus-map/PlaceLink.svelte";
import { publicationDetailHref } from "@/features/publications/lib/publication-page-navigation";
import SaveButton from "@/features/saved-items/components/SaveButton.svelte";
import type {
  YoungEventPage,
  YoungOrganizerSummary,
  YoungSourceFreshness,
} from "@/features/young/server/young-event-service";
import type { EndlessScrollState } from "@/lib/navigation/endless-list.svelte";
import type { YoungListPageCopy } from "@/lib/shell/page-copy";
import { formatShanghaiDate } from "@/lib/time/shanghai-format";
import { youngDateRange } from "../lib/young-event-display";
import { youngDetailHref } from "../lib/young-navigation";
import type { organizerProfile } from "../server/organizer-profile";
import YoungEventsPage from "./YoungEventsPage.svelte";

type Props = {
  profile: Awaited<ReturnType<typeof organizerProfile>>;
  publicationTitle: string;
  copy: YoungListPageCopy;
  organizer: YoungOrganizerSummary;
  source: YoungSourceFreshness;
  categories: string[];
  tableFilters: Record<string, string>;
  events: Pick<YoungEventPage, "data">;
  endless: EndlessScrollState;
};

let {
  profile,
  publicationTitle,
  copy,
  organizer,
  source,
  events,
  categories,
  tableFilters,
  endless,
}: Props = $props();

import { page } from "$app/state";

const locale = $derived(page.data.locale ?? "zh-cn");
const youngCopy = $derived(copy.youngEvents);
</script>

{#snippet header()}
    <PageHeader title={organizer.name} eyebrow={youngCopy.organizer} inlineActions>
      {#snippet actions()}
        <SaveButton type="organizer" id={organizer.id} name={organizer.name} />
      {/snippet}
    </PageHeader>
{/snippet}

{#if profile && (profile.places.length || profile.stories.length)}
  <CollectionPage {header} title={organizer.name} panel={false}>
    {#if profile.places.length}
      <ul class="flex flex-wrap gap-x-6 gap-y-2 text-sm">
        {#each profile.places as address (JSON.stringify([address.placeKey, address.detail]))}
          {@const label=[address.place.name,address.detail].filter(Boolean).join(" · ")}<li>{#if address.target}<PlaceLink target={address.target} {label} card/>{:else}{label}{/if}</li>
        {/each}
      </ul>
    {/if}
    <div class="grid min-w-0 grid-cols-[repeat(auto-fit,minmax(min(100%,20rem),1fr))] items-start gap-8">
      <section class="min-w-0">
        <h2 class="pb-2 text-lg font-semibold">{youngCopy.organizerEvents}</h2>
        {#each events.data as event (event.youngId)}
          <article class="grid gap-1 border-t py-3 wrap-anywhere">
            <a class="record-title hover:underline" href={youngDetailHref(event.youngId)}>{event.name}</a>
            <p class="record-meta">{[youngDateRange(event.startAt,event.endAt,youngCopy, locale),event.location].filter(Boolean).join(" · ")}</p>
          </article>
        {:else}
          <p class="record-meta">{youngCopy.organizerEmptyDescription}</p>
        {/each}
        {#if endless.hasMore}
          <EndlessScroll state={endless} labels={copy.common.endlessScroll} />
        {/if}
      </section>
      {#if profile.stories.length}
        <section class="min-w-0">
          <h2 class="pb-2 text-lg font-semibold">{publicationTitle}</h2>
          {#each profile.stories as story (story.id)}
            <article class="grid gap-1 border-t py-3 wrap-anywhere">
              <a class="record-title hover:underline" href={publicationDetailHref(story.id,null,story.publicationType)}>{story.revision.title}</a>
              {#if story.revision.publishedAt}
                <p class="record-meta">{formatShanghaiDate(story.revision.publishedAt)}</p>
              {/if}
            </article>
          {/each}
        </section>
      {/if}
    </div>
  </CollectionPage>
{:else}
  <YoungEventsPage {header} {copy} {categories} {tableFilters} organizers={[]} data={events.data} {source} {endless} organizerScope={organizer.id} />
{/if}

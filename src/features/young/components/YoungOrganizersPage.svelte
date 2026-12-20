<script lang="ts">
import BrowseFilters from "#lib/components/BrowseFilters.svelte";
import CollectionEmpty from "#lib/components/CollectionEmpty.svelte";
import CollectionPage from "#lib/components/CollectionPage.svelte";
import DirectoryTabs from "#lib/components/DirectoryTabs.svelte";
import EndlessScroll from "#lib/components/EndlessScroll.svelte";
import ModelIcon from "#lib/components/ModelIcon.svelte";
import RecordCollection from "#lib/components/RecordCollection.svelte";
import RecordLinkCard from "#lib/components/RecordLinkCard.svelte";
import RecordMetadata from "#lib/components/RecordMetadata.svelte";
import { getShellCopy } from "#lib/components/shell/app-shell-actions.js";
import TableFilterFields from "#lib/components/TableFilterFields.svelte";
import SaveButton from "@/features/saved-items/components/SaveButton.svelte";
import type {
  YoungOrganizerSummary,
  YoungSourceFreshness,
} from "@/features/young/server/young-event-service";
import type { EndlessScrollState } from "@/lib/navigation/endless-list.svelte";
import { createFilterDraft } from "@/lib/navigation/filter-draft.svelte";
import type { YoungListPageCopy } from "@/lib/shell/page-copy";
import { activeTableFilters } from "@/lib/table-filters";
import { youngOrganizerHref } from "../lib/young-organization-filter";
import { youngOrganizerTableFields } from "../lib/young-table-filters";
import YoungEventFilters from "./YoungEventFilters.svelte";

type Props = {
  copy: YoungListPageCopy;
  data: YoungOrganizerSummary[];
  endless: EndlessScrollState;
  tableFilters: Record<string, string>;
  source: YoungSourceFreshness;
};

let { copy, data, endless, tableFilters, source }: Props = $props();

const shell = getShellCopy();
const draft = createFilterDraft(() => tableFilters);
const fields = $derived(youngOrganizerTableFields(copy));
const clearHref = "/catalog/young-organizers";
const activeFilters = $derived(
  activeTableFilters(clearHref, tableFilters, fields, copy.common.tableFilters),
);
const youngCopy = $derived(copy.youngEvents);
const commonLabels = $derived(copy.common);

function eventsHref(id: string) {
  return `/catalog/young-events?active=true&organizerId=${encodeURIComponent(id)}`;
}
</script>

{#snippet paginationFooter()}
  <EndlessScroll state={endless} labels={commonLabels.endlessScroll} />
{/snippet}

{#snippet columnFilter(field: (typeof fields)[number], prefix: string)}
  <YoungEventFilters {copy} fields={[field]} values={draft.values} applied={tableFilters} onchange={draft.update} label={field.label} prefix={`${prefix}-${field.name}`} formId="young-organizer-filters" />
{/snippet}

<CollectionPage
  footer={endless.hasMore ? paginationFooter : undefined}
  title={youngCopy.organizersTitle}
>
  {#snippet before()}<DirectoryTabs />{/snippet}
  {#snippet toolbar()}
    <BrowseFilters
      formId="young-organizer-filters"
      {clearHref}
      {draft}
      {activeFilters}
      {commonLabels}
      filterTitle={commonLabels.filterTitle}
      searchLabel={youngCopy.organizerSearchLabel}
      searchPlaceholder={youngCopy.organizerSearchPlaceholder}
    >
      <TableFilterFields
        {fields}
        values={draft.values}
        onchange={draft.update}
        labels={commonLabels.tableFilters}
        idPrefix="organizers-dialog"
        formId="young-organizer-filters"
      />
    </BrowseFilters>
  {/snippet}
  <RecordCollection
    rows={data}
    rowKey={(organizer) => organizer.id}
    label={youngCopy.organizersTitle}
    columns={fields.length + 1}
  >
    {#snippet empty()}
      <CollectionEmpty title={youngCopy.noOrganizersFound} description={youngCopy.organizersDescription} />
    {/snippet}
    {#snippet card(organizer)}
      <div class="flex min-w-0 items-center gap-2"><div class="min-w-0 flex-1">
      <RecordLinkCard
        href={youngOrganizerHref(organizer.id)}
        name={organizer.name}
        model="organizer"
        count={organizer.activeCount}
        countLabel={youngCopy.activeEvents}
        countHref={eventsHref(organizer.id)}
        countModel="activity"
      >
        <RecordMetadata values={[
          `${youngCopy.upcomingEvents} ${organizer.upcomingCount}`,
          `${youngCopy.historyEvents} ${organizer.historyCount}`,
        ]} />
      </RecordLinkCard>
      </div><SaveButton compact type="organizer" id={organizer.id} name={organizer.name} /></div>
    {/snippet}
    {#snippet header()}
      <thead>
        <tr>
          {#each fields as field (field.name)}
            <th scope="col">{@render columnFilter(field, "desktop")}</th>
          {/each}
          <th class="w-14 text-center" scope="col">{shell().shell.directory.save}</th>
        </tr>
      </thead>
    {/snippet}
    {#snippet cells(organizer)}
      <td class="p-0">
        <a class="block px-4 py-3 font-medium underline-offset-4 hover:underline" href={youngOrganizerHref(organizer.id)}>
          <ModelIcon model="organizer" />{organizer.name}
        </a>
      </td>
      <td class="p-0 tabular-nums">
        <a
          class="block px-(--table-cell-inset) py-3 underline underline-offset-4"
          href={eventsHref(organizer.id)}
        >
          <span class="sr-only">{organizer.name} {youngCopy.activeEvents}</span>
          <ModelIcon model="activity" />{organizer.activeCount}
        </a>
      </td>
      <td class="tabular-nums">{organizer.upcomingCount}</td>
      <td class="tabular-nums">{organizer.historyCount}</td>
      <td class="text-center"><SaveButton compact type="organizer" id={organizer.id} name={organizer.name} /></td>
    {/snippet}
  </RecordCollection>
</CollectionPage>

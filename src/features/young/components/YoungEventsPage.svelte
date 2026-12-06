<script lang="ts">
import type { Snippet } from "svelte";
import CollectionEmpty from "#lib/components/CollectionEmpty.svelte";
import CollectionPage from "#lib/components/CollectionPage.svelte";
import EndlessScroll from "#lib/components/EndlessScroll.svelte";
import FilterDialog from "#lib/components/FilterDialog.svelte";
import MobileListCard from "#lib/components/MobileListCard.svelte";
import ResponsiveCollection from "#lib/components/ResponsiveCollection.svelte";
import SearchField from "#lib/components/SearchField.svelte";
import TableFilterFields from "#lib/components/TableFilterFields.svelte";
import { Badge } from "#lib/components/ui/badge/index.js";
import { Button } from "#lib/components/ui/button/index.js";
import * as Item from "#lib/components/ui/item/index.js";
import Table from "#lib/components/ui/table/table.svelte";
import { resolveStatusToken } from "#lib/ui/action-status-tokens.js";
import type {
  YoungEventSummary,
  YoungOrganizerSummary,
  YoungSourceFreshness,
} from "@/features/young/server/young-event-service";
import type { EndlessScrollState } from "@/lib/navigation/endless-list.svelte";
import type { AppPageCopy } from "@/lib/shell/page-copy";
import { tableFilterValues } from "@/lib/table-filters";
import { page as appPage } from "$app/state";
import {
  groupYoungEventsByStartDate,
  youngCapacity,
  youngDateRange,
  youngEventStatusLabel,
  youngLegacyOrganizerLabel,
  youngListDayLabel,
  youngListTimeLabel,
} from "../lib/young-event-display";
import { youngDetailHref } from "../lib/young-navigation";
import { youngEventTableFields } from "../lib/young-table-filters";
import YoungEventFilters from "./YoungEventFilters.svelte";

type Props = {
  header?: Snippet;
  organizerScope?: string;
  readOnly?: boolean;
  categories: string[];
  copy: AppPageCopy;
  data: YoungEventSummary[];
  tableFilters: Record<string, string>;
  organizers: Pick<YoungOrganizerSummary, "id" | "name">[];
  source: YoungSourceFreshness;
  endless: EndlessScrollState;
};

let {
  header,
  organizerScope,
  readOnly = false,
  categories,
  copy,
  data,
  tableFilters,
  organizers,
  endless,
  source,
}: Props = $props();

let draft = $derived({ ...tableFilters });
const deferOrganizers = $derived(!readOnly && !organizerScope);
let loadedOrganizers = $state.raw<Props["organizers"]>();
let loadingOrganizers = $state(false);
let organizerLoadFailed = $state(false);
const fields = $derived(
  youngEventTableFields(
    copy,
    categories,
    deferOrganizers ? (loadedOrganizers ?? organizers) : organizers,
    draft.timeBasis,
    draft.category,
  ).filter((field) => !organizerScope || field.name !== "organizerId"),
);
const appliedFields = $derived(
  youngEventTableFields(
    copy,
    categories,
    organizers,
    tableFilters.timeBasis,
    tableFilters.category,
  ),
);
const columns = $derived([
  { label: copy.youngEvents.eventName, names: ["search"] },
  { label: copy.youngEvents.eventTime, names: ["startAt"] },
  { label: copy.youngEvents.location, names: ["location"] },
  { label: copy.youngEvents.capacity, names: ["capacity", "appliedCount"] },
  { label: copy.youngEvents.status, names: ["status"] },
]);
function patchDraft(patch: Record<string, string>) {
  draft = { ...draft, ...patch };
}

async function preloadOrganizers() {
  if (!deferOrganizers || loadedOrganizers || loadingOrganizers || organizerLoadFailed) return;
  loadingOrganizers = true;
  try {
    const response = await fetch("/_internal/catalog/young-organizer-options", {
      credentials: "omit",
    });
    if (!response.ok) throw new Error("Unable to load organizers");
    loadedOrganizers = await response.json();
  } catch {
    organizerLoadFailed = true;
  } finally {
    loadingOrganizers = false;
  }
}

function setFilterOpen(open: boolean) {
  filterOpen = open;
  if (open) void preloadOrganizers();
}

function retryOrganizers() {
  organizerLoadFailed = false;
  void preloadOrganizers();
}

function summaryValue(field: (typeof fields)[number], value: string) {
  return field.options
    ? value
        .split(",")
        .map(
          (item) =>
            field.options?.find((option) => option.value === item)?.label ??
            item,
        )
        .join(", ")
    : value;
}
const youngCopy = $derived(copy.youngEvents);
const commonLabels = $derived(copy.common);

const descriptionParts = $derived(
  youngCopy.description.split(youngCopy.platformName),
);
const locale = $derived(appPage.data.locale === "en-us" ? "en-us" : "zh-cn");
const groups = $derived(groupYoungEventsByStartDate(data));
function listTime(event: YoungEventSummary) {
  return youngListTimeLabel(event.startAt, event.isActive, youngCopy);
}

function listStatus(event: YoungEventSummary) {
  return youngEventStatusLabel(event, youngCopy);
}
let filterOpen = $state(false);
</script>

{#snippet metaBadges(event: YoungEventSummary)}
  {@const legacyOrganizer = youngLegacyOrganizerLabel(event)}
  <div class="mt-1 flex min-w-0 flex-wrap items-center gap-1.5" data-testid="young-list-metadata">
    {#each [event.category, event.module, event.activityLevel] as value}
      {#if value?.trim()}
        <Badge variant="outline" class="h-auto max-w-full whitespace-normal [overflow-wrap:anywhere]">{value}</Badge>
      {/if}
    {/each}
    {#if (event.department || event.departmentId) && !organizerScope}
      <span class="text-xs text-muted-foreground [overflow-wrap:anywhere]">{event.department ?? event.departmentId}</span>
    {:else if event.organizers?.length && !organizerScope}
      <ul class="flex flex-wrap gap-x-2 text-xs text-muted-foreground [overflow-wrap:anywhere]">
        {#each event.organizers as organizer (organizer.sourceId)}
          <li>{organizer.name ?? organizer.sourceId}</li>
        {/each}
      </ul>
    {:else if legacyOrganizer && !organizerScope}
      <span class="text-xs text-muted-foreground [overflow-wrap:anywhere]">{legacyOrganizer}</span>
    {/if}
  </div>
{/snippet}

{#snippet statusBadge(event: YoungEventSummary)}
  <Badge
    data-status-token={resolveStatusToken({
      status: event.status,
      isActive: event.isActive,
    })}
    variant={`status-${resolveStatusToken(event)}`}
  >
    {listStatus(event)}
  </Badge>
{/snippet}

{#snippet paginationFooter()}
  <div class="grid w-full gap-3">
    <EndlessScroll state={endless} labels={commonLabels.endlessScroll} />
  </div>
{/snippet}

{#snippet description()}
  <p class="mt-1 max-w-2xl text-muted-foreground [overflow-wrap:anywhere]">
    {#each descriptionParts as part, index (index)}
      {part}{#if index < descriptionParts.length - 1}{#if readOnly}<span>{youngCopy.platformName}</span>{:else}<a class="underline underline-offset-4" href="https://young.ustc.edu.cn" rel="noreferrer noopener" target="_blank">{youngCopy.platformName}</a>{/if}{/if}
    {/each}
  </p>
{/snippet}

{#snippet empty()}
  <CollectionEmpty description={organizerScope ? youngCopy.organizerEmptyDescription : youngCopy.description} title={youngCopy.noEventsFound} variant="browse" />
{/snippet}

{#snippet columnFilter(label: string, names: string[], prefix: string)}
  <YoungEventFilters {copy} fields={fields.filter((field) => names.includes(field.name))} values={draft} applied={tableFilters} onchange={patchDraft} {label} prefix={`${prefix}-${names[0]}`} formId="young-event-filters" />
{/snippet}

{#snippet eventTable()}
  <Table containerLabel={youngCopy.organizerEvents} class={organizerScope ? "table-fixed xl:table-auto" : undefined}>
    <thead>
      <tr>
        <th>{@render columnFilter(youngCopy.eventName, ["search"], "desktop")}</th>
        <th class="hidden sm:table-cell">{@render columnFilter(youngCopy.eventTime, ["startAt"], "desktop")}</th>
        <th class="hidden xl:table-cell">{@render columnFilter(youngCopy.location, ["location"], "desktop")}</th>
        <th class="hidden xl:table-cell">{@render columnFilter(youngCopy.capacity, ["capacity", "appliedCount"], "desktop")}</th>
        <th class="w-24 xl:w-auto">{@render columnFilter(youngCopy.status, ["status"], "desktop")}</th>
      </tr>
    </thead>
    <tbody>
      {#each data as event (event.youngId)}
        <tr>
          <td>
              <a class="font-medium underline-offset-4 hover:underline" href={youngDetailHref(event.youngId)}>
                <span>{event.name}</span>
              </a>
              {#if organizerScope}
                <span class="block text-xs leading-5 text-muted-foreground sm:hidden">{youngDateRange(event.startAt, event.endAt, youngCopy) ?? youngCopy.unknownTime}</span>
              {/if}
              {@render metaBadges(event)}
          </td>
          <td class="hidden sm:table-cell">{youngDateRange(event.startAt, event.endAt, youngCopy) ?? youngCopy.unknownTime}</td>
          <td class="hidden xl:table-cell"><span>{event.location ?? ""}</span></td>
            <td class="hidden text-left tabular-nums xl:table-cell">{event.appliedCount != null || event.capacity != null ? youngCapacity(event.appliedCount, event.capacity, youngCopy.unknownValue) : ""}</td>
          <td>{@render statusBadge(event)}</td>
        </tr>
      {/each}
    {#if data.length === 0}<tr><td colspan={5}>{@render empty()}</td></tr>{/if}
    </tbody>
  </Table>
{/snippet}

<CollectionPage {header} footer={endless.hasMore ? paginationFooter : undefined} title={youngCopy.title}>
  {#snippet belowTitle()}
    {@render description()}
  {/snippet}
  <section class="grid min-w-0 gap-3">
      <div class="grid min-w-0 gap-3" data-slot="table-filter-toolbar">
      <div class="flex min-w-0 items-center gap-2">
      <form id="young-event-filters" onsubmit={() => { filterOpen = false; }} action={organizerScope ? `/catalog/young-events/organizers/${encodeURIComponent(organizerScope)}` : "/catalog/young-events"} method="get" class="flex min-w-0 flex-1 items-center gap-2" data-slot="table-filter-apply">
        {#each Object.entries(draft).filter(([, value]) => value) as [name, value]}
          {#if name === "category"}
            {#each tableFilterValues(value) as category}
              <input type="hidden" name="category" value={decodeURIComponent(category)} />
            {/each}
          {:else}
            <input type="hidden" {name} {value} />
          {/if}
        {/each}
        <div class="flex min-w-0 flex-1">
          <SearchField id="young-event-search" label={copy.common.search} placeholder={youngCopy.searchPlaceholder} bind:value={() => draft.search ?? "", (value) => patchDraft({ search: value })} />
        </div>
        <Button type="submit">{copy.common.applyFilters}</Button>
      </form>
      <FilterDialog title={youngCopy.moreFilters} bind:open={() => filterOpen, setFilterOpen} onintent={deferOrganizers ? preloadOrganizers : undefined} count={appliedFields.filter(field => Boolean(tableFilters[field.name])).length}>
        {#if deferOrganizers && loadingOrganizers}
          <p role="status">{copy.common.loading}</p>
        {:else if deferOrganizers && organizerLoadFailed}
          <Button variant="outline" onclick={retryOrganizers}>{copy.comments.retry}</Button>
        {/if}
        <TableFilterFields {fields} values={draft} onchange={patchDraft} labels={copy.common.tableFilters} idPrefix="young-dialog" formId="young-event-filters" />
        {#snippet actions()}
          <Button variant="outline" href={organizerScope ? `/catalog/young-events/organizers/${encodeURIComponent(organizerScope)}` : "/catalog/young-events"}>{copy.common.clear}</Button>
          <Button type="submit" form="young-event-filters">{copy.common.applyFilters}</Button>
        {/snippet}
      </FilterDialog>
      </div>
      </div>
      {#if appliedFields.some((field) => tableFilters[field.name])}
        <div class="hidden flex-wrap gap-2 md:flex" role="group" aria-label={youngCopy.activeFilters}>
          {#each appliedFields.filter((field) => tableFilters[field.name]) as field}
            <Badge variant="outline" class="h-auto max-w-full whitespace-normal [overflow-wrap:anywhere]">{field.label}: {summaryValue(field, tableFilters[field.name])}</Badge>
          {/each}
        </div>
      {/if}
      {#if organizerScope}
        {@render eventTable()}
      {:else}
      <ResponsiveCollection desktop={eventTable}>
        {#snippet mobile()}

          {#if data.length > 0}
          <div class="grid gap-6">
            {#each groups as group (group.key || "unknown")}
              <section class="grid gap-1">
                  <h2 class="text-sm font-medium text-muted-foreground">
                    {youngListDayLabel(group.key, locale, youngCopy.unknownTime)}
                  </h2>
                <Item.Group rows role="list">
                  {#each group.events as event (event.youngId)}
                    <div role="listitem">
                      <MobileListCard href={youngDetailHref(event.youngId)}>
                        <Item.Content class="min-w-0 basis-full [overflow-wrap:anywhere]">
                          <Item.Title>{event.name}</Item.Title>
                          <p class="record-meta">
                            <span>{listTime(event)}</span>
                            {#if event.location}<span> · {event.location}</span>{/if}
                          </p>
                          {@render metaBadges(event)}
                        </Item.Content>
                        <Item.Actions>
                          {@render statusBadge(event)}
                        </Item.Actions>
                      </MobileListCard>
                    </div>
                  {/each}
                </Item.Group>
              </section>
            {/each}
          </div>
          {:else}
            {@render empty()}
          {/if}
        {/snippet}

      </ResponsiveCollection>
      {/if}

  </section>
</CollectionPage>

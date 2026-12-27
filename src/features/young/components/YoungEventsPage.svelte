<script lang="ts">
import type { Snippet } from "svelte";
import BrowseFilters from "#lib/components/BrowseFilters.svelte";
import CollectionEmpty from "#lib/components/CollectionEmpty.svelte";
import CollectionPage from "#lib/components/CollectionPage.svelte";
import DirectoryTabs from "#lib/components/DirectoryTabs.svelte";
import EndlessScroll from "#lib/components/EndlessScroll.svelte";
import MobileListCard from "#lib/components/MobileListCard.svelte";
import ModelLabel from "#lib/components/ModelLabel.svelte";
import ResponsiveCollection from "#lib/components/ResponsiveCollection.svelte";
import { getShellCopy } from "#lib/components/shell/app-shell-actions.js";
import TableFilterFields from "#lib/components/TableFilterFields.svelte";
import { Badge } from "#lib/components/ui/badge/index.js";
import * as Item from "#lib/components/ui/item/index.js";
import Table from "#lib/components/ui/table/table.svelte";
import ActivityFollow from "@/features/activities/components/ActivityFollow.svelte";
import ActivitySourceLinks from "@/features/activities/components/ActivitySourceLinks.svelte";
import { activityHref } from "@/features/activities/lib/activity";
import { activityDirectoryCopy } from "@/features/activities/lib/directory-copy";
import {
  activityRowId,
  noticeActivityState,
  noticeActivityTime,
  noticeClockLabel,
} from "@/features/activities/lib/directory-display";
import type { ActivityDirectoryRow } from "@/features/activities/server/directory";
import { publicSearchAliases } from "@/features/search/lib/public-search";
import type {
  YoungOrganizerSummary,
  YoungSourceFreshness,
  YoungWebEventSummary,
} from "@/features/young/server/young-event-service";
import type { EndlessScrollState } from "@/lib/navigation/endless-list.svelte";
import { createFilterDraft } from "@/lib/navigation/filter-draft.svelte";
import type { YoungListPageCopy } from "@/lib/shell/page-copy";
import { activeTableFilters } from "@/lib/table-filters";
import { page as appPage } from "$app/state";
import {
  youngCategoryLabel,
  youngSessionCount,
} from "../lib/young-event-category";
import { createYoungEventClock } from "../lib/young-event-clock.svelte";
import {
  groupYoungEventsByStartDate,
  youngDateRange,
  youngDateTime,
  youngEventCapacity,
  youngLegacyOrganizerLabel,
  youngListDayLabel,
  youngListTimeLabel,
  youngTimestamp,
} from "../lib/young-event-display";
import {
  youngEventStatus,
  youngStatusMatcher,
} from "../lib/young-event-status";
import { youngFilterEntries } from "../lib/young-navigation";
import {
  youngOrganizationFilter,
  youngOrganizerHref,
} from "../lib/young-organization-filter";
import { youngEventTableFields } from "../lib/young-table-filters";
import YoungEventFilters from "./YoungEventFilters.svelte";
import YoungEventStatus from "./YoungEventStatus.svelte";
import YoungSourceNotice from "./YoungSourceNotice.svelte";

type Props = {
  header?: Snippet;
  organizerScope?: string;
  categories: string[];
  copy: YoungListPageCopy;
  data: ActivityDirectoryRow[];
  tableFilters: Record<string, string>;
  organizers: Pick<YoungOrganizerSummary, "id" | "name">[];
  source: YoungSourceFreshness;
  endless: EndlessScrollState;
};

let {
  header,
  organizerScope,
  categories,
  copy,
  data: items,
  tableFilters,
  organizers,
  endless,
  source,
}: Props = $props();

const activitySource = $derived(
  tableFilters.source === "notice" || tableFilters.source === "young"
    ? tableFilters.source
    : "all",
);
const now = createYoungEventClock(
  () =>
    items.filter(
      (event): event is YoungWebEventSummary => !("activityId" in event),
    ),
  "timeline",
);
const aliases = $derived(publicSearchAliases(tableFilters.search));
const draft = createFilterDraft(() => tableFilters);
function filtersFor(values: Record<string, string>) {
  return youngEventTableFields(
    copy,
    categories,
    organizers,
    values.timeBasis,
    values.category,
  ).filter((field) => {
    if (organizerScope && field.name === "organizerId") return false;
    return (
      activitySource !== "notice" ||
      ["search", "startAt", "location", "status", "dateUnknown"].includes(
        field.name,
      )
    );
  });
}
const fields = $derived(filtersFor(draft.values));
const appliedFields = $derived.by(() => {
  const fields = filtersFor(tableFilters);
  const id = tableFilters.organizationId;
  if (id) {
    const unit = organizers.find(
      (option) => option.id === youngOrganizationFilter(id),
    );
    fields.push({
      name: "organizationId",
      label: copy.youngEvents.organizingUnits,
      options: [{ value: id, label: unit?.name || id }],
    });
  }
  return fields;
});
const clearHref = $derived(
  organizerScope ? youngOrganizerHref(organizerScope) : appPage.url.pathname,
);
const activeFilters = $derived(
  activeTableFilters(
    clearHref,
    tableFilters,
    appliedFields,
    copy.common.tableFilters,
    youngFilterEntries(tableFilters),
  ),
);
const youngCopy = $derived(copy.youngEvents);
const locale = $derived(appPage.data.locale === "en-us" ? "en-us" : "zh-cn");
const directoryCopy = $derived(activityDirectoryCopy(locale));
const title = $derived(organizerScope ? youngCopy.title : directoryCopy.title);
// The server filters before pagination. Drop a row if its phase changes
// while the user is still looking at this page.
const data = $derived.by(() => {
  const rows =
    tableFilters.order === "closing"
      ? items.filter(
          (event) =>
            !("activityId" in event) &&
            youngEventStatus(event, now(), youngCopy).canRegister,
        )
      : tableFilters.order === "soon"
        ? items.filter(
            (event) =>
              event.startAt &&
              Date.parse(event.startAt) > now() &&
              (!("activityId" in event) ||
                !["cancelled", "resolved"].includes(event.change)),
          )
        : items;
  if (!tableFilters.status) return rows;
  const filter = youngStatusMatcher(tableFilters.status, youngCopy);
  return rows.filter(
    (event) =>
      "activityId" in event ||
      filter.matches(youngEventStatus(event, now(), youngCopy).label),
  );
});
function orderHref(order: string) {
  const params = new URLSearchParams(appPage.url.search);
  params.delete("page");
  if (order) params.set("order", order);
  else params.delete("order");
  if (order === "closing") params.delete("status");
  return appPage.url.pathname + (params.size ? "?" + params : "");
}
const commonLabels = $derived(copy.common);

const descriptionParts = $derived(
  youngCopy.description.split(youngCopy.platformName),
);
const closing = $derived(tableFilters.order === "closing");
const groups = $derived(
  groupYoungEventsByStartDate(data, (event) =>
    closing && !("activityId" in event) ? event.applyEndAt : event.startAt,
  ),
);
function eventTime(event: ActivityDirectoryRow) {
  if ("activityId" in event) return noticeActivityTime(event, locale);
  return (
    youngDateRange(event.startAt, event.endAt, youngCopy, locale) ??
    (event.isActive ? youngCopy.unknownTime : youngCopy.unknownValue)
  );
}
function groupedTime(event: ActivityDirectoryRow) {
  if ("activityId" in event) return noticeClockLabel(event, locale);
  const start = youngListTimeLabel(event.startAt, event.isActive, youngCopy);
  if (!event.startAt || !event.endAt)
    return event.endAt ? eventTime(event) : start;
  if (
    youngDateTime(event.startAt)?.split(" ")[0] !==
    youngDateTime(event.endAt)?.split(" ")[0]
  )
    return eventTime(event);
  return `${start}–${youngListTimeLabel(event.endAt, event.isActive, youngCopy)}`;
}
const shell = getShellCopy();
</script>

{#snippet metaBadges(event: ActivityDirectoryRow)}
  {#if "activityId" in event}
    <span class="text-xs text-muted-foreground">{directoryCopy.notice}</span>
  {:else}
  {@const legacyOrganizer = youngLegacyOrganizerLabel(event)}
  {@const type = youngCategoryLabel(event.category, youngCopy)}
  {@const category = event.sessionCount ? `${type} · ${youngSessionCount(event.sessionCount, youngCopy)}` : type}
  <div class="flex min-w-0 flex-wrap items-center gap-1.5">
    {#each [category, event.module, event.activityLevel] as value, index (index)}
      {#if value?.trim()}
        <Badge variant="outline" class="h-auto max-w-full whitespace-normal [overflow-wrap:anywhere]">{value}</Badge>
      {/if}
    {/each}
    {#if event.seriesName}
      <span class="basis-full text-xs text-muted-foreground wrap-anywhere">{youngCopy.seriesParent} · {event.seriesName}</span>
    {/if}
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
  {/if}
{/snippet}

{#snippet statusBadge(event: ActivityDirectoryRow)}
  {#if "activityId" in event}
    {@const status = noticeActivityState(event, now())}
    <Badge
      variant={status === "cancelled" ? "destructive" : status === "active" ? "status-active" : status === "ended" || status === "past" ? "status-ended" : "outline"}
      class="h-auto max-w-full whitespace-normal wrap-anywhere"
    >{directoryCopy.state[status]}</Badge>
  {:else}
    <YoungEventStatus status={youngEventStatus(event, now(), youngCopy)} />
  {/if}
{/snippet}

{#snippet paginationFooter()}
  <EndlessScroll state={endless} labels={commonLabels.endlessScroll} />
{/snippet}

{#snippet description()}
  <p class="mt-1 max-w-2xl text-muted-foreground [overflow-wrap:anywhere]">
    {#if organizerScope}
      {#each descriptionParts as part, index (index)}
        {part}{#if index < descriptionParts.length - 1}<a class="underline underline-offset-4" href="https://young.ustc.edu.cn" rel="noreferrer noopener" target="_blank">{youngCopy.platformName}</a>{/if}
      {/each}
    {:else}
      {directoryCopy.description}
    {/if}
  </p>
{/snippet}

{#snippet empty()}
  <CollectionEmpty
    description={activeFilters.length ? youngCopy.noMatches : organizerScope ? youngCopy.organizerEmptyDescription : directoryCopy.description}
    title={youngCopy.noEventsFound}
  />
{/snippet}

{#snippet columnFilter(label: string, names: string[])}
  <YoungEventFilters
    {copy}
    fields={fields.filter((field) => names.includes(field.name))}
    values={draft.values}
    applied={tableFilters}
    onchange={draft.update}
    {label}
    prefix={`desktop-${names[0]}`}
    formId="young-event-filters"
  />
{/snippet}

{#snippet eventTable()}
  <Table containerLabel={organizerScope ? youngCopy.organizerEvents : title}>
    <thead>
      <tr>
        <th scope="col">{@render columnFilter(youngCopy.eventName, ["search"])}</th>
        <th scope="col">{@render columnFilter(youngCopy.eventTime, ["startAt"])}</th>
        <th scope="col">{@render columnFilter(youngCopy.location, ["location"])}</th>
        {#if activitySource !== "notice"}
          <th scope="col">{@render columnFilter(youngCopy.capacity, ["capacity", "appliedCount"])}</th>
        {/if}
        <th scope="col">{@render columnFilter(youngCopy.status, ["status"])}</th>
        <th scope="col" class="w-14">{shell().shell.directory.save}</th>
      </tr>
    </thead>
    <tbody>
      {#each data as event (activityRowId(event))}
        <tr>
          <td class="wrap-anywhere">
            <a class="record-title underline-offset-4 hover:underline" href={activityHref(activityRowId(event))}>
              <ModelLabel model="activity">{event.name}</ModelLabel>
            </a>
            {@render metaBadges(event)}
          </td>
          <td class="text-balance tabular-nums">{#if closing && !("activityId" in event) && event.applyEndAt}<div class="text-sm text-primary-text">{youngCopy.signupDeadline} · {youngTimestamp(event.applyEndAt,locale)}</div>{youngCopy.eventTime} · {/if}{eventTime(event)}</td>
          <td class="min-w-32 text-balance wrap-anywhere">{event.location ?? ""}</td>
          {#if activitySource !== "notice"}
            <td class="tabular-nums">
              {#if !("activityId" in event)}{youngEventCapacity(event, youngCopy.unknownValue) ?? ""}{/if}
            </td>
          {/if}
          <td class="min-w-32">{@render statusBadge(event)}</td>
          <td><ActivityFollow compact activityId={activityRowId(event)} {locale} title={event.name} /></td>
        </tr>
      {:else}
        <tr><td colspan={activitySource === "notice" ? 5 : 6}>{@render empty()}</td></tr>
      {/each}
    </tbody>
  </Table>
{/snippet}

<CollectionPage {header} footer={endless.hasMore ? paginationFooter : undefined} {title}>
  {#snippet before()}
    {#if !organizerScope}
      <div class="flex flex-wrap items-center gap-2">
        <DirectoryTabs />
        <ActivitySourceLinks source={activitySource} {locale} />
      </div>
    {/if}
  {/snippet}
  {#snippet belowTitle()}
    {@render description()}
  {/snippet}
  {#snippet toolbar()}
    <div class="flex flex-wrap items-center gap-x-3 text-sm">
      {#each [["",youngCopy.defaultOrder],["week",youngCopy.thisWeek],["soon",youngCopy.soonest],["closing",youngCopy.closingSoon]] as [order,label] (order)}
        {#if activitySource !== "notice" || order !== "closing"}
          <a href={orderHref(order)} aria-current={(tableFilters.order??"")===order?"page":undefined} class="py-2 text-primary-text hover:underline aria-[current=page]:font-semibold aria-[current=page]:underline">{label}</a>
        {/if}
      {/each}
    </div>
    <BrowseFilters
      formId="young-event-filters"
      {clearHref}
      {draft}
      {activeFilters}
      {commonLabels}
      entries={youngFilterEntries(draft.values)}
      filterTitle={youngCopy.moreFilters}
      searchLabel={youngCopy.searchLabel}
      searchPlaceholder={youngCopy.searchPlaceholder}
    >
      <TableFilterFields
        {fields}
        values={draft.values}
        onchange={draft.update}
        labels={commonLabels.tableFilters}
        idPrefix="young-dialog"
        formId="young-event-filters"
      />
    </BrowseFilters>
    {#if activitySource !== "notice"}<YoungSourceNotice {source} labels={youngCopy} />{/if}
    {#if aliases.length}
      <p class="text-sm text-muted-foreground">{youngCopy.alsoSearch} {aliases.join(" · ")}</p>
    {/if}
  {/snippet}
  <ResponsiveCollection desktop={eventTable}>
    {#snippet mobile()}
      <div class="grid min-w-0 gap-5">
        {#each groups as group (group.key)}
          <section class="grid min-w-0 gap-1">
            <h2 class="text-sm font-medium text-muted-foreground">
              {#if closing}{youngCopy.signupDeadline} · {/if}{youngListDayLabel(group.key, locale, youngCopy.unknownDates)}
            </h2>
            <Item.Group rows role="list">
              {#each group.events as event (activityRowId(event))}
                <div role="listitem">
                  <div class="flex flex-wrap items-center justify-end">
                    <MobileListCard class="flex-[1_1_10rem]" href={activityHref(activityRowId(event))}>
                      <Item.Content class="min-w-0 gap-1.5">
                        <div class="flex flex-wrap items-start gap-2">
                          <Item.Title class="block min-w-0 flex-[1_1_8rem] line-clamp-none">
                            <ModelLabel model="activity">{event.name}</ModelLabel>
                          </Item.Title>
                          {@render statusBadge(event)}
                        </div>
                        <p class="record-meta wrap-anywhere">
                          <span class="tabular-nums">{#if closing && !("activityId" in event)}{youngListTimeLabel(event.applyEndAt,event.isActive,youngCopy)} · {youngCopy.eventTime} {eventTime(event)}{:else}{groupedTime(event)}{/if}</span>
                          {#if event.location} · {event.location}{/if}
                        </p>
                        {@render metaBadges(event)}
                      </Item.Content>
                    </MobileListCard>
                    <ActivityFollow compact activityId={activityRowId(event)} {locale} title={event.name} />
                  </div>
                </div>
              {/each}
            </Item.Group>
          </section>
        {:else}
          {@render empty()}
        {/each}
      </div>
    {/snippet}
  </ResponsiveCollection>
</CollectionPage>

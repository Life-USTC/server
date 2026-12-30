<script lang="ts">
import type { Snippet } from "svelte";
import BrowseFilters from "#lib/components/BrowseFilters.svelte";
import CollectionEmpty from "#lib/components/CollectionEmpty.svelte";
import CollectionPage from "#lib/components/CollectionPage.svelte";
import DirectoryTabs from "#lib/components/DirectoryTabs.svelte";
import EndlessScroll from "#lib/components/EndlessScroll.svelte";
import TableFilterFields from "#lib/components/TableFilterFields.svelte";
import ActivityCardContent from "@/features/activities/components/ActivityCardContent.svelte";
import ActivityFollow from "@/features/activities/components/ActivityFollow.svelte";
import ActivitySourceLinks from "@/features/activities/components/ActivitySourceLinks.svelte";
import { activityHref } from "@/features/activities/lib/activity";
import { activityDirectoryCopy } from "@/features/activities/lib/directory-copy";
import {
  activityRowId,
  activityRowSource,
} from "@/features/activities/lib/directory-display";
import { activityListTime } from "@/features/activities/lib/list-time";
import type { ActivityDirectoryRow } from "@/features/activities/server/directory";
import { publicSearchAliases } from "@/features/search/lib/public-search";
import YoungEventStatus from "@/features/young/components/YoungEventStatus.svelte";
import {
  youngCategoryLabel,
  youngSessionCount,
} from "@/features/young/lib/young-event-category";
import { createYoungEventClock } from "@/features/young/lib/young-event-clock.svelte";
import {
  youngEventStatus,
  youngStatusMatcher,
} from "@/features/young/lib/young-event-status";
import type {
  YoungEventSummary,
  YoungOrganizerSummary,
  YoungSourceFreshness,
} from "@/features/young/server/young-event-service";
import type { EndlessScrollState } from "@/lib/navigation/endless-list.svelte";
import { createFilterDraft } from "@/lib/navigation/filter-draft.svelte";
import type { YoungListPageCopy } from "@/lib/shell/page-copy";
import { activeTableFilters } from "@/lib/table-filters";
import { page as appPage } from "$app/state";
import {
  groupYoungEventsByStartDate,
  youngListDayLabel,
} from "../lib/young-event-display";
import type { YoungEventsView } from "../lib/young-event-view";
import { youngFilterEntries } from "../lib/young-navigation";
import {
  youngOrganizationFilter,
  youngOrganizerHref,
} from "../lib/young-organization-filter";
import { youngEventTableFields } from "../lib/young-table-filters";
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
  view?: YoungEventsView;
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
  view = "single",
}: Props = $props();

const activitySource = $derived(
  tableFilters.source === "notice" || tableFilters.source === "young"
    ? tableFilters.source
    : "all",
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
      ["search", "startAt", "location", "dateUnknown"].includes(field.name)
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
const title = $derived(
  organizerScope
    ? youngCopy.title
    : view === "long-term"
      ? locale === "en-us"
        ? "Long-term activities"
        : "长时间活动"
      : view === "series"
        ? locale === "en-us"
          ? "Activity series"
          : "系列活动"
        : directoryCopy.title,
);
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
const now = createYoungEventClock(() =>
  items.filter((event): event is YoungEventSummary => !("activityId" in event)),
);
// The server filters before pagination. Drop a row if its phase changes
// while the user is still looking at this page.
const data = $derived.by(() => {
  const current = now();
  const statusFilter = tableFilters.status
    ? youngStatusMatcher(tableFilters.status, youngCopy)
    : undefined;
  return items.filter((event) => {
    if ("activityId" in event) return true;
    const status = youngEventStatus(event, current, youngCopy);
    if (tableFilters.order === "closing" && !status.canRegister) return false;
    if (
      tableFilters.order === "soon" &&
      (!event.startAt || Date.parse(event.startAt) <= current)
    )
      return false;
    return !statusFilter || statusFilter.matches(status.label);
  });
});
const groups = $derived.by(() => {
  const grouped = groupYoungEventsByStartDate(data, (event) =>
    tableFilters.order === "closing" && !("activityId" in event)
      ? event.applyEndAt
      : event.startAt,
  );
  if (tableFilters.order) return grouped;
  return grouped.sort((a, b) => {
    if (!a.key) return 1;
    if (!b.key) return -1;
    return a.key.localeCompare(b.key);
  });
});
function eventTime(event: ActivityDirectoryRow) {
  const parts = activityListTime(event, locale, youngCopy);
  if (parts.length) return parts;
  return !("activityId" in event) && event.isActive
    ? [youngCopy.unknownTime]
    : [];
}
function registration(event: ActivityDirectoryRow) {
  if ("activityId" in event) return null;
  if (event.capacity != null) {
    const applied = event.appliedCount ?? youngCopy.unknownValue;
    return `${youngCopy.appliedCount} ${applied} / ${event.capacity}`;
  }
  return event.appliedCount == null
    ? null
    : `${youngCopy.appliedCount} ${event.appliedCount}`;
}
function facts(event: ActivityDirectoryRow) {
  if ("activityId" in event) return [];
  const category = youngCategoryLabel(event.category, youngCopy);
  const categoryFact =
    event.sessionCount == null
      ? category
      : `${category} · ${youngSessionCount(event.sessionCount, youngCopy)}`;
  return [
    categoryFact,
    event.seriesName ? `${youngCopy.seriesParent} · ${event.seriesName}` : null,
  ].filter((value): value is string => Boolean(value));
}
function eventStatusFor(event: ActivityDirectoryRow) {
  return "activityId" in event
    ? null
    : youngEventStatus(event, now(), youngCopy);
}
</script>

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

<CollectionPage {header} footer={endless.hasMore ? paginationFooter : undefined} {title}>
  {#snippet before()}
    {#if !organizerScope}
      <div class="grid min-w-0 gap-2">
        <DirectoryTabs />
        <nav aria-label="活动类型" class="flex flex-wrap gap-x-4 gap-y-1 text-sm">
          <a class:font-semibold={view === "single"} class:text-primary-text={view === "single"} href="/activities">单次活动</a>
          <a class:font-semibold={view === "long-term"} class:text-primary-text={view === "long-term"} href="/activities/long-term">长时间活动</a>
          <a class:font-semibold={view === "series"} class:text-primary-text={view === "series"} href="/activities/series">系列活动</a>
        </nav>
      </div>
    {/if}
  {/snippet}
  {#snippet belowTitle()}
    {@render description()}
  {/snippet}
  {#snippet toolbar()}
    {#if !organizerScope}
      <ActivitySourceLinks source={activitySource} {locale} />
    {/if}
    <div class="flex flex-wrap items-center gap-x-3 text-sm">
      {#each [["", youngCopy.defaultOrder], ["week", youngCopy.thisWeek], ["soon", youngCopy.soonest], ["closing", youngCopy.closingSoon]] as [order, label] (order)}
        {#if activitySource !== "notice" || order !== "closing"}
          <a href={orderHref(order)} aria-current={(tableFilters.order ?? "") === order ? "page" : undefined} class="py-2 text-primary-text hover:underline aria-[current=page]:font-semibold aria-[current=page]:underline">{label}</a>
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
  <div class="grid min-w-0 gap-8" role="list" aria-label={organizerScope ? youngCopy.organizerEvents : title}>
    {#each groups as group (group.key)}
      <section class="grid min-w-0 gap-2" aria-labelledby={`activity-day-${group.key || "unknown"}`}>
        <h2 id={`activity-day-${group.key || "unknown"}`} class="text-sm font-semibold text-muted-foreground">
          {youngListDayLabel(group.key, locale, youngCopy.unknownDates)}
        </h2>
        <div class="grid min-w-0 gap-2">
          {#each group.events as event (activityRowId(event))}
            {@const registrationText = registration(event)}
            {@const eventStatus = eventStatusFor(event)}
            <article class="flex h-28 min-w-0 items-start gap-3 overflow-hidden rounded-lg border bg-card p-4 shadow-sm" role="listitem">
              <a class="group min-w-0 flex-1" href={activityHref(activityRowId(event))}>
                <ActivityCardContent
                  title={event.name}
                  source={directoryCopy[activityRowSource(event)]}
                  time={eventTime(event).join(" ")}
                  location={event.location}
                  facts={[...facts(event), ...(registrationText ? [registrationText] : [])]}
                >
                  {#snippet status()}
                    {#if (eventStatus)}<YoungEventStatus status={eventStatus} />{/if}
                  {/snippet}
                </ActivityCardContent>
              </a>
              <ActivityFollow compact activityId={activityRowId(event)} {locale} title={event.name} />
            </article>
          {/each}
        </div>
      </section>
    {:else}
      {@render empty()}
    {/each}
  </div>
</CollectionPage>

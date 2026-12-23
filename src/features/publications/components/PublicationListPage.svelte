<script lang="ts">
import BellPlus from "@lucide/svelte/icons/bell-plus";
import { onMount } from "svelte";
import ActiveFilters, {
  type ActiveFilter,
} from "#lib/components/ActiveFilters.svelte";
import CollectionPage from "#lib/components/CollectionPage.svelte";
import DirectoryTabs from "#lib/components/DirectoryTabs.svelte";
import EmptyState from "#lib/components/EmptyState.svelte";
import EndlessScroll from "#lib/components/EndlessScroll.svelte";
import FilterActions from "#lib/components/FilterActions.svelte";
import FilterToolbar from "#lib/components/FilterToolbar.svelte";
import SearchField from "#lib/components/SearchField.svelte";
import { toolbarControlClass } from "#lib/components/toolbar-control.js";
import { Badge } from "#lib/components/ui/badge/index.js";
import { Button } from "#lib/components/ui/button/index.js";
import * as ToggleGroup from "#lib/components/ui/toggle-group/index.js";
import { formatShanghaiDate } from "#lib/time/shanghai-format.js";
import {
  publicationFilterIds,
  publicationFilterLevels,
  publicationFilterValues,
} from "@/features/publications/lib/publication-filter-view";
import {
  noticeHistoryHref,
  publicationDetailHref,
  publicationListHref,
} from "@/features/publications/lib/publication-page-navigation";
import {
  asksForShuttleTimetable,
  mainPublicationTopic,
  publicationQuery,
} from "@/features/publications/lib/publication-query";
import SaveButton from "@/features/saved-items/components/SaveButton.svelte";
import { publicSearchAliases } from "@/features/search/lib/public-search";
import {
  isNoticeTopic,
  noticeKeyword,
} from "@/lib/api/schemas/notice-keywords";
import type { EndlessScrollState } from "@/lib/navigation/endless-list.svelte";
import { createFilterDraft } from "@/lib/navigation/filter-draft.svelte";
import { goto } from "$app/navigation";
import PublicationTypeBadge from "./PublicationTypeBadge.svelte";
import type {
  PublicationListPageData,
  PublicationPageCopy,
} from "./publication-component-types";

let {
  copy,
  data,
  endless,
}: {
  copy: PublicationPageCopy;
  data: PublicationListPageData;
  endless: EndlessScrollState;
} = $props();
const embeddedUrl = /https?:\/\/\S+/iu;
let filtersOpen = $state(false);
let ready = $state(false);
onMount(() => {
  ready = true;
});
const appliedFilters = $derived(data.filters);
const interpretation = $derived(
  publicationQuery(appliedFilters.query ?? "", appliedFilters.type),
);
const searchLabels = $derived(
  interpretation
    ? [
        interpretation.period && copy.searchPeriods[interpretation.period],
        !appliedFilters.type &&
          interpretation.type &&
          copy[interpretation.type],
        ...interpretation.topics.filter(
          (topic) => topic !== "奖学金" || !interpretation?.award,
        ),
        interpretation.text,
        interpretation.focus && copy.searchFocus[interpretation.focus],
      ].filter(Boolean)
    : [],
);
const suggestedKeyword = $derived.by(() => {
  if (appliedFilters.keyword) return appliedFilters.keyword;
  if (interpretation?.award) return interpretation.award;
  if (interpretation?.eventName)
    return noticeKeyword.safeParse(interpretation.eventName).data;
  // Never offer a whole question as a literal subscription. For a campus
  // or audience qualifier, suggest the subject, then let the reader confirm.
  if (interpretation?.topics.length) {
    return mainPublicationTopic(interpretation.topics);
  }
  const query = appliedFilters.query;
  if (!query) return;
  if (asksForShuttleTimetable(query, interpretation)) return "校车";
  const phrase = interpretation?.text ?? query;
  // A punctuation-only rewrite can still leave a whole question. A type or
  // period can delimit a real subject, as in “最近有哪些量子讲座通知？”.
  const subject =
    interpretation?.type || interpretation?.period ? phrase : query;
  if (
    /[？?]|有没有|有哪些|怎么|什么|如何|几点|在哪|能不能|[吗呢]$/u.test(subject)
  )
    return;
  return noticeKeyword.safeParse(phrase).data;
});
const subscriptionHref = $derived(
  "/workspace/notice-keywords" +
    (suggestedKeyword
      ? `?keyword=${encodeURIComponent(suggestedKeyword)}`
      : ""),
);
const aliases = $derived(
  publicSearchAliases(
    interpretation?.topics.length && !interpretation.award
      ? appliedFilters.query
      : (interpretation?.text ?? appliedFilters.query),
  ),
);
const draft = createFilterDraft(() => publicationFilterValues(appliedFilters));
const advancedCount = $derived(
  publicationFilterIds(draft.values.source).length +
    publicationFilterLevels(draft.values.organizationLevel).length +
    Number(draft.values.fold === "1"),
);
const dirty = $derived(
  Object.entries(publicationFilterValues(appliedFilters)).some(
    ([name, value]) => (draft.values[name] ?? "") !== value,
  ),
);
function change(patch: Record<string, string>) {
  draft.update(patch);
}
function changeType(value: string) {
  if (value === "all" || value === "news" || value === "notice")
    change({ type: value === "all" ? "" : value });
}
function reset() {
  draft.update(publicationFilterValues({}));
  filtersOpen = false;
  void goto("/news", { reset: false });
}
function apply(event: SubmitEvent) {
  // Preserve the native portal submitter until SvelteKit constructs FormData.
  draft.submit(event);
}
const returnHref = $derived(
  publicationListHref(data.filters, data.publications.pagination.page),
);
type PublicationActiveFilter = ActiveFilter & {
  name: "type" | "keyword" | "query" | "source" | "organizationLevel" | "fold";
  value?: string;
  targetAppliedPatch?: Record<string, string>;
};
const activeFilters = $derived<PublicationActiveFilter[]>([
  ...(data.filters.keyword
    ? [
        {
          name: "keyword" as const,
          label: copy.keyword.replace(
            "{keyword}",
            () => data.filters.keyword ?? "",
          ),
          href: publicationListHref({ ...data.filters, keyword: undefined }),
        },
      ]
    : []),
  ...(data.filters.type
    ? [
        {
          name: "type" as const,
          label: data.filters.type === "news" ? copy.news : copy.notice,
          href: publicationListHref({ ...data.filters, type: undefined }),
        },
      ]
    : []),
  ...(data.filters.query
    ? [
        {
          name: "query" as const,
          label: data.filters.query,
          href: publicationListHref({ ...data.filters, query: undefined }),
        },
      ]
    : []),
  ...(data.filters.source ?? []).map((id) => ({
    name: "source" as const,
    value: id,
    targetAppliedPatch: {
      source: (data.filters.source ?? [])
        .filter((item) => item !== id)
        .join(","),
    },
    label: data.sourceOptions.find((source) => source.id === id)?.name ?? id,
    href: publicationListHref({
      ...data.filters,
      source: data.filters.source?.filter((source) => source !== id),
    }),
  })),
  ...(data.filters.organizationLevel ?? []).map((level) => ({
    name: "organizationLevel" as const,
    value: level,
    targetAppliedPatch: {
      organizationLevel: (data.filters.organizationLevel ?? [])
        .filter((item) => item !== level)
        .join(","),
    },
    label: copy.organizationLevelLabels[level],
    href: publicationListHref({
      ...data.filters,
      organizationLevel: data.filters.organizationLevel?.filter(
        (item) => item !== level,
      ),
    }),
  })),
  ...(data.filters.fold
    ? [
        {
          name: "fold" as const,
          label: copy.foldToggle,
          href: publicationListHref({ ...data.filters, fold: undefined }),
        },
      ]
    : []),
]);
function removeFilter(event: MouseEvent, href: string) {
  const filter = activeFilters.find((item) => item.href === href);
  if (!filter) return;
  const value =
    filter.value !== undefined
      ? publicationFilterIds(draft.values[filter.name])
          .filter((item) => item !== filter.value)
          .join(",")
      : "";
  // Compare against the actual target URL value so an explicitly empty source
  // or level draft is not replaced by the target's remaining applied IDs.
  if (draft.remove(event, [filter.name], filter.targetAppliedPatch))
    draft.update({ [filter.name]: value });
}
</script>

<svelte:head><title>{copy.pageTitle} - Life@USTC</title></svelte:head>

{#snippet pagination()}
  <EndlessScroll state={endless} labels={copy.endlessScroll} />
{/snippet}

<CollectionPage footer={endless.hasMore ? pagination : undefined} title={copy.pageTitle} actionsClass="w-auto max-w-full">
  {#snippet before()}<DirectoryTabs />{/snippet}
  {#snippet actions()}
    <Button
      href={subscriptionHref}
      class="max-w-full text-balance whitespace-normal [overflow-wrap:anywhere] max-md:px-[min(1.25rem,20px)]"
      variant="outline"
      data-sveltekit-preload-data={false}
    >
      <BellPlus aria-hidden="true" />{copy.follow}
    </Button>
  {/snippet}
  {#snippet toolbar()}
    <div class="grid min-w-0 gap-3">
      <form id="publication-filters" class="min-w-0" method="get" action="/news" onsubmit={apply}>
        {#if draft.values.type}<input type="hidden" name="type" value={draft.values.type} />{/if}
        {#if draft.values.keyword}<input type="hidden" name="keyword" value={draft.values.keyword} />{/if}
        {#each publicationFilterIds(draft.values.source) as source (source)}<input type="hidden" name="source" value={source} />{/each}
        {#each publicationFilterLevels(draft.values.organizationLevel) as level (level)}<input type="hidden" name="organizationLevel" value={level} />{/each}
        {#if draft.values.fold === "1"}<input type="hidden" name="fold" value="1" />{/if}
        <FilterToolbar filterTitle={copy.advancedFilters} activeCount={advancedCount} bind:open={filtersOpen} disabled={!ready} advancedBeforeActions>
          {#snippet primary()}
            <div class="flex min-w-0 flex-1 max-md:basis-[max(8rem,100%-7rem)] md:min-w-52">
              <SearchField
                id="publication-query"
                name="query"
                label={copy.search}
                value={draft.values.query ?? ""}
                oninput={(event) => change({ query: event.currentTarget.value })}
                placeholder={copy.searchPlaceholder}
                maxlength={200}
                disabled={!ready}
              />
            </div>
            <ToggleGroup.Root
              required
              variant="outline"
              disabled={!ready}
              bind:value={() => draft.values.type || "all", changeType}
              aria-label={copy.publicationType}
              class="max-md:order-1 max-md:min-w-0 max-md:basis-40 max-md:grow max-md:[&>button]:flex-auto max-sm:[&>button]:min-w-[44px]! max-sm:[&>button]:px-[min(0.375rem,6px)]"
            >
              <ToggleGroup.Item value="all" class={toolbarControlClass}>{copy.all}</ToggleGroup.Item>
              <ToggleGroup.Item value="news" class={toolbarControlClass}>{copy.news}</ToggleGroup.Item>
              <ToggleGroup.Item value="notice" class={toolbarControlClass}>{copy.notice}</ToggleGroup.Item>
            </ToggleGroup.Root>
          {/snippet}
          {#snippet advanced()}
            {#await import("./PublicationAdvancedFilters.svelte")}
              <div class="h-6 animate-pulse rounded bg-muted" role="progressbar" aria-label={copy.sourceFilter}></div>
            {:then {default:PublicationAdvancedFilters}}
              <PublicationAdvancedFilters {copy} sourceOptions={data.sourceOptions} values={draft.values} onchange={change} disabled={!ready} />
            {/await}
          {/snippet}
          {#snippet advancedFooter()}
            <FilterActions form="publication-filters" applyLabel={copy.applyFilters} resetLabel={copy.clearFilters} onreset={reset} disabled={!ready} />
          {/snippet}
          {#snippet actions()}
            {#if !filtersOpen}
              <FilterActions applyLabel={copy.applyFilters} shortApplyLabel={copy.applyShort} resetLabel={copy.clearFilters} onreset={reset} disabled={!ready} />
            {/if}
          {/snippet}
        </FilterToolbar>
      </form>
      {#if dirty}<p class="text-sm text-muted-foreground" role="status">{copy.pendingFilters}</p>{/if}
      <ActiveFilters
        items={activeFilters.map((filter) => ({
          ...filter, removeLabel: copy.removeFilter.replace("{filter}", () => filter.label),
        }))}
        ariaLabel={copy.activeFilters}
        clearLabel={copy.clearFilters}
        disabled={!ready}
        onremove={removeFilter}
      />
      {#if searchLabels.length}
        <p class="text-sm text-muted-foreground [overflow-wrap:anywhere]">{copy.searchInterpretation} {searchLabels.join(" · ")}</p>
      {/if}
      {#if aliases.length}
        <p class="text-sm text-muted-foreground">{copy.alsoSearch} {aliases.join(" · ")}</p>
      {/if}
      {#if suggestedKeyword && !dirty}
        {@const keyword = suggestedKeyword}
        {@const historyHref = noticeHistoryHref(keyword)}
        {#if historyHref !== publicationListHref(appliedFilters)}
          <p class="flex min-w-0 flex-wrap items-baseline gap-x-3 text-sm text-muted-foreground">
            <a class="max-w-full py-0.5 text-primary-text underline-offset-4 hover:underline [overflow-wrap:anywhere]"
              href={historyHref} data-sveltekit-preload-data={false}>
              {copy.previewKeyword.replace("{keyword}", () => keyword)}
            </a>
            <span>{isNoticeTopic(keyword) ? copy.topicScope : copy.phraseScope}</span>
          </p>
        {/if}
      {/if}
    </div>
  {/snippet}

    {#if data.publications.data.length === 0}
      <EmptyState variant="results" title={data.hasPublications ? copy.noMatchTitle : copy.emptyTitle} description={data.hasPublications ? copy.noMatchDescription : copy.emptyDescription} />
    {:else}
      <ul class="record-list" aria-label={copy.pageTitle}>
        {#each data.publications.data as item (item.id)}
          {@const summary = item.revision.summary}
          <li class="record-row relative pe-12!">
            <div class="absolute top-2 end-0"><SaveButton compact type="publication" id={item.id} name={item.revision.title} /></div>
            <h2 class="record-title min-w-0">
              <a class="hover:underline" href={publicationDetailHref(item.id, returnHref)}>{item.revision.title}</a>
            </h2>
            <div class="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 record-meta">
              <PublicationTypeBadge type={item.publicationType} {copy} />
              <a class="min-w-0 hover:underline [overflow-wrap:anywhere]" href={item.organizerHref ?? publicationListHref({ source: [item.source.id] })}>{item.source.name}</a>
              <span>{copy.organizationLevelLabels[item.source.organizationLevel]}</span>
              {#if item.revision.publishedAt}<span>{formatShanghaiDate(item.revision.publishedAt)}</span>{/if}
              {#if item.revision.updatedAtSource && (!item.revision.publishedAt || formatShanghaiDate(item.revision.updatedAtSource) !== formatShanghaiDate(item.revision.publishedAt))}
                <span>{copy.updatedAt}: {formatShanghaiDate(item.revision.updatedAtSource)}</span>
              {/if}
              {#if item.foldGroup}<Badge variant="secondary">{(item.foldGroup.siblingCount === 1 ? copy.foldSiblingCountOne : copy.foldSiblingCount).replace("{count}", String(item.foldGroup.siblingCount))}</Badge>{/if}
            </div>
            {#if summary}
              <p
                class="min-w-0 text-sm leading-relaxed text-muted-foreground [overflow-wrap:anywhere] {embeddedUrl.test(summary)
                  ? 'line-clamp-1'
                  : 'line-clamp-2'}"
              >
                {summary}
              </p>
            {/if}
            {#if item.topics.length}
              <div class="flex flex-wrap gap-x-3 text-sm text-primary-text">
                {#each item.topics.slice(0,3) as keyword (keyword)}
                  <a class="py-0.5 hover:underline underline-offset-4" href={publicationListHref({...data.filters, keyword})}>#{keyword}</a>
                {/each}
              </div>
            {/if}
          </li>
        {/each}
      </ul>
    {/if}
</CollectionPage>

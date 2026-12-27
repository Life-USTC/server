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
import { Badge } from "#lib/components/ui/badge/index.js";
import { Button } from "#lib/components/ui/button/index.js";
import { formatShanghaiDate } from "#lib/time/shanghai-format.js";
import { isClosed, isPast } from "@/features/agent/lib/timeline";
import {
  publicationFilterIds,
  publicationFilterLevels,
  publicationFilterValues,
} from "@/features/publications/lib/publication-filter-view";
import {
  noticeFollowHref,
  noticeHistoryHref,
  publicationDetailHref,
  publicationListHref,
  publicationScenePath,
} from "@/features/publications/lib/publication-page-navigation";
import {
  publicationQuery,
  subscriptionSubject,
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
let filtersOpen = $state(false);
let ready = $state(false);
onMount(() => {
  ready = true;
});
const appliedFilters = $derived(data.filters);
const isNotice = $derived(appliedFilters.type === "notice");
const scenePath = $derived(publicationScenePath(appliedFilters.type));
const otherSceneHref = $derived(
  appliedFilters.query &&
    publicationListHref({
      ...appliedFilters,
      type: isNotice ? "news" : "notice",
      keyword: undefined,
    }),
);
const interpretation = $derived(
  publicationQuery(appliedFilters.query ?? "", appliedFilters.type),
);
const searchLabels = $derived(
  interpretation
    ? [
        interpretation.period && copy.searchPeriods[interpretation.period],
        ...interpretation.topics.filter(
          (topic) => !interpretation?.text.includes(topic),
        ),
        interpretation.text,
        interpretation.focus && copy.searchFocus[interpretation.focus],
      ].filter(Boolean)
    : [],
);
const suggestedKeyword = $derived(
  isNotice
    ? (appliedFilters.keyword ??
        noticeKeyword.safeParse(
          subscriptionSubject(appliedFilters.query ?? "", interpretation),
        ).data)
    : undefined,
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
function reset() {
  const scope = { type: data.filters.type };
  draft.update(publicationFilterValues(scope));
  filtersOpen = false;
  void goto(publicationListHref(scope), { reset: false });
}
function apply(event: SubmitEvent) {
  // Preserve the native portal submitter until SvelteKit constructs FormData.
  draft.submit(event);
}
const returnHref = $derived(
  publicationListHref(data.filters, data.publications.pagination.page),
);
type PublicationActiveFilter = ActiveFilter & {
  name: "keyword" | "query" | "source" | "organizationLevel" | "fold";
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
    {#if isNotice}
    <Button
      href={noticeFollowHref(suggestedKeyword)}
      title={suggestedKeyword ? (isNoticeTopic(suggestedKeyword) ? copy.topicScope : copy.phraseScope) : undefined}
      class="max-w-full text-balance whitespace-normal [overflow-wrap:anywhere] max-md:px-[min(1.25rem,20px)]"
      variant="outline"
      data-sveltekit-preload-data={false}
    >
      <BellPlus aria-hidden="true" />{copy.follow}
    </Button>
    {/if}
  {/snippet}
  {#snippet toolbar()}
    <div class="grid min-w-0 gap-3">
      <form id="publication-filters" class="min-w-0" method="get" action={scenePath} onsubmit={apply}>
        {#if draft.values.keyword}<input type="hidden" name="keyword" value={draft.values.keyword} />{/if}
        {#each publicationFilterIds(draft.values.source) as source (source)}<input type="hidden" name="source" value={source} />{/each}
        {#each publicationFilterLevels(draft.values.organizationLevel) as level (level)}<input type="hidden" name="organizationLevel" value={level} />{/each}
        {#if draft.values.fold === "1"}<input type="hidden" name="fold" value="1" />{/if}
        <FilterToolbar filterTitle={copy.advancedFilters} activeCount={advancedCount} bind:open={filtersOpen} disabled={!ready} advancedBeforeActions>
          {#snippet primary()}
            <div class="flex min-w-0 flex-1 max-md:min-w-[7rem] md:min-w-52">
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
        items={activeFilters.filter(filter => filter.name !== "query" || dirty).map((filter) => ({
          ...filter, removeLabel: copy.removeFilter.replace("{filter}", () => filter.label),
        }))}
        ariaLabel={copy.activeFilters}
        clearLabel={copy.clearFilters}
        disabled={!ready}
        onremove={removeFilter}
      />
      {#if !dirty}
        <div class="flex min-w-0 flex-wrap items-baseline gap-x-4 gap-y-1 text-sm text-muted-foreground [overflow-wrap:anywhere] empty:hidden">
          {#if searchLabels.length}
            <span>{copy.searchInterpretation} {searchLabels.join(" · ")}</span>
          {/if}
          {#if aliases.length}<span>{copy.alsoSearch} {aliases.join(" · ")}</span>{/if}
          {#if otherSceneHref && copy.otherSceneSearch}
            <a class="text-primary-text underline-offset-4 hover:underline" href={otherSceneHref} data-sveltekit-preload-data={false}>
              {copy.otherSceneSearch}
            </a>
          {/if}
          {#if suggestedKeyword}
            {@const historyHref = noticeHistoryHref(suggestedKeyword)}
            {#if historyHref !== publicationListHref(appliedFilters)}
              <a class="text-primary-text underline-offset-4 hover:underline" href={historyHref} data-sveltekit-preload-data={false}>
                {copy.previewKeyword.replace("{keyword}", () => suggestedKeyword)}
              </a>
            {/if}
          {/if}
        </div>
      {/if}
    </div>
  {/snippet}

    {#if data.publications.data.length === 0}
      <EmptyState variant="results" title={data.hasPublications ? copy.noMatchTitle : copy.emptyTitle} description={data.hasPublications ? copy.noMatchDescription : copy.emptyDescription} />
    {:else}
      <ul class="record-list" aria-label={copy.pageTitle}>
        {#each data.publications.data as item (item.id)}
          {@const reviewed = item.reviewed}
          {@const summary = reviewed?.updated ? "" : (reviewed?.summary || item.revision.summary)}
          {@const state = reviewed?.state}
          {@const status = reviewed?.updated && !isClosed(state) ? copy.campus.updated : state && copy.campus.state[state]}
          {@const topics = [...new Set([...item.topics, ...(reviewed?.tags ?? [])])]}
          <li class="record-row relative gap-1.5 py-4">
            <div class="absolute top-2 end-0"><SaveButton compact type="publication" id={item.id} name={item.revision.title} /></div>
            <h2 class="record-title min-w-0 pe-11 text-pretty text-base leading-6">
              {#if isNotice && status}
                <span class={["me-1 text-sm", state === "cancelled" ? "text-destructive-text" : isPast(state) ? "text-muted-foreground" : "text-primary-text"]}>{status}</span>
              {/if}
              <a class="hover:underline" href={publicationDetailHref(item.id, returnHref, item.publicationType)}>{item.revision.title}</a>
            </h2>
            <div class="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 record-meta md:gap-x-3">
              <a class="min-w-0 hover:underline [overflow-wrap:anywhere]" title={copy.organizationLevelLabels[item.source.organizationLevel]} href={item.organizerHref ?? publicationListHref({ type: data.filters.type, source: [item.source.id] })}>{item.source.name}</a>
              {#if item.revision.publishedAt}<span>{formatShanghaiDate(item.revision.publishedAt)}</span>{/if}
              {#if item.revision.updatedAtSource && (!item.revision.publishedAt || formatShanghaiDate(item.revision.updatedAtSource) !== formatShanghaiDate(item.revision.publishedAt))}
                <span>{copy.updatedAt}: {formatShanghaiDate(item.revision.updatedAtSource)}</span>
              {/if}
              {#if topics.length}
                <details class="min-w-0 open:basis-full">
                  <summary class="cursor-pointer hover:text-foreground">{copy.topics}</summary>
                  <div class="mt-1 flex flex-wrap gap-x-3 text-sm text-primary-text [overflow-wrap:anywhere]">
                    {#each topics as keyword (keyword)}
                      <a class="py-0.5 hover:underline underline-offset-4" href={publicationListHref(item.topics.includes(keyword) ? {...data.filters, keyword} : {type: item.publicationType, query: keyword, fold:true})}>#{keyword}</a>
                    {/each}
                  </div>
                </details>
              {/if}
              {#if item.foldGroup}<Badge variant="secondary">{(item.foldGroup.siblingCount === 1 ? copy.foldSiblingCountOne : copy.foldSiblingCount).replace("{count}", String(item.foldGroup.siblingCount))}</Badge>{/if}
            </div>
            {#if summary}
              <p class="line-clamp-2 min-w-0 text-sm leading-relaxed text-muted-foreground [overflow-wrap:anywhere]">
                {summary}
              </p>
            {/if}
          </li>
        {/each}
      </ul>
    {/if}
</CollectionPage>

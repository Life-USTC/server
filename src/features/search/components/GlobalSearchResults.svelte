<script lang="ts">
import ExternalLinkIcon from "@lucide/svelte/icons/external-link";
import CollectionEmpty from "#lib/components/CollectionEmpty.svelte";
import TruncatedCode from "#lib/components/TruncatedCode.svelte";
import { Button } from "#lib/components/ui/button/index.js";
import { Separator } from "#lib/components/ui/separator/index.js";
import { Spinner } from "#lib/components/ui/spinner/index.js";
import { modelIcons } from "#lib/model-icons.js";
import type { LayoutCopy } from "#lib/shell/layout-server-data.js";
import { cn } from "#lib/utils.js";
import { publicationListHref } from "@/features/publications/lib/publication-page-navigation";
import {
  asksForShuttleTimetable,
  publicationQuery,
} from "@/features/publications/lib/publication-query";
import { campusShortcut } from "@/features/search/lib/campus-shortcut";
import type { GlobalSearch } from "@/features/search/lib/global-search.svelte";
import type { GlobalSearchResultGroupType } from "@/features/search/server/global-search-types";
import { formatMessage } from "@/shared/lib/format-message";

let {
  search,
  copy,
}: {
  search: GlobalSearch;
  copy: LayoutCopy["globalSearch"];
} = $props();

function applyQuery(query: string) {
  search.update(query, "action");
  search.input.element?.focus();
}

const groupIcons: Record<
  GlobalSearchResultGroupType,
  typeof modelIcons.course
> = {
  courses: modelIcons.course,
  homeworks: modelIcons.homework,
  links: modelIcons.link,
  publications: modelIcons.news,
  rooms: modelIcons.room,
  sections: modelIcons.section,
  teachers: modelIcons.teacher,
  todos: modelIcons.todo,
  youngEvents: modelIcons.activity,
  youngOrganizers: modelIcons.organizer,
};

const exampleTypes = [
  "courses",
  "sections",
  "teachers",
  "rooms",
  "youngEvents",
  "youngOrganizers",
  "links",
  "publications",
] as const;
const scopeId = $derived(search.scopeId);
const question = $derived(search.input.text.trim());
const intent = $derived(publicationQuery(question));
const shortcut = $derived(campusShortcut(question));
const showTimetable = $derived(
  !shortcut && asksForShuttleTimetable(question, intent),
);
const publicationGroup = $derived(
  search.groups.find((group) => group.type === "publications"),
);
const publicationBrowse = $derived.by(() => {
  const types = intent?.type
    ? [intent.type]
    : intent?.topics.length || intent?.eventName || intent?.award
      ? (["news", "notice"] as const)
      : [];
  return types.filter(
    (type) =>
      !publicationGroup?.publicationRoutes?.some(
        (route) => route.type === type,
      ),
  );
});

function browsePublicationLabel(type: "news" | "notice") {
  return type === "notice" ? copy.browseNotices : copy.browseNews;
}
</script>

{#if shortcut}
  <a href={shortcut.href} class="mx-2 mb-2 flex min-h-11 items-center gap-2 rounded-lg bg-accent px-3 py-2 text-sm font-medium text-primary-text hover:underline focus-visible:outline-2">
    {copy[shortcut.key]}
    {#if shortcut.href.includes("?from=")}<span class="text-foreground">{question}</span>{/if}
  </a>
{/if}

{#if search.phase === "searching"}
  <div class="flex items-center justify-center gap-2 px-2 py-10 text-sm text-muted-foreground" role="status">
    <Spinner class="size-4 shrink-0" />
    <span>{copy.searching}</span>
  </div>
{:else if search.phase === "initial"}
  <div class="@container/examples grid min-w-0 gap-2" class:p-2={search.dialog}>
    <p class="text-sm font-medium text-muted-foreground" id={`${scopeId}-examples`}>{copy.examplesLabel}</p>
    <div
      class="grid min-w-0 grid-cols-1 gap-1 @min-[19rem]/examples:grid-cols-2 @min-[46rem]/examples:grid-cols-4"
      aria-labelledby={`${scopeId}-examples`}
      role="group"
    >
      {#each exampleTypes as type (type)}
        {@const query = copy.examples[type]}
        {@const Icon = groupIcons[type]}
        <Button
          aria-label={query}
          aria-describedby={`${scopeId}-example-${type}`}
          class="justify-start gap-3 p-2"
          size="block"
          variant="ghost"
          onclick={() => applyQuery(query)}
        >
          <span class="grid size-8 shrink-0 place-items-center rounded-lg bg-primary-text/10 text-primary-text">
            <Icon aria-hidden="true" class="size-4" />
          </span>
          <span class="grid min-w-0 [overflow-wrap:anywhere]">
            <span>{query}</span>
            <span class="text-xs font-normal text-muted-foreground" id={`${scopeId}-example-${type}`}>{copy.groups[type]}</span>
          </span>
        </Button>
      {/each}
    </div>
    {#if search.signedIn}
      <p class="text-sm text-muted-foreground" id={`${scopeId}-personal-scope`}>{copy.personalScope}</p>
    {/if}
  </div>
{:else if search.phase === "hint"}
  <p class="px-2 py-6 text-center text-muted-foreground text-sm">
    {copy.hint}
  </p>
{:else if search.phase === "failed"}
  <div class="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 px-2 py-6 text-sm [@media(max-height:30rem)]:py-1">
    <p role="alert">{copy.loadFailed}</p>
    <Button size="sm" variant="outline" onclick={search.retry}>{copy.retry}</Button>
  </div>
{:else if search.phase === "empty" && !shortcut}
  <div role="status">
    <CollectionEmpty
      title={copy.noResults}
      variant="filter-clear"
      clearFilterLabel={copy.clearSearch}
      onClearFilter={() => applyQuery("")}
    />
  </div>
{:else}
  <div>
    {#each search.groups as group, groupIndex (group.type)}
      {@const Icon = groupIcons[group.type]}
      {#if groupIndex > 0}
        <Separator decorative class="my-2" />
      {/if}
      {@const headingId = `${scopeId}-group-${group.type}`}
      {@const heading = copy.groups[group.type]}
      {@const allLabel = formatMessage(copy.viewAllGroup, { group: heading })}
      <div aria-labelledby={headingId} role="group" class="px-2 py-1">
        <div class="flex flex-wrap items-center justify-between gap-x-3 px-2">
          <p class="py-1 text-xs font-medium text-muted-foreground uppercase tracking-wide" id={headingId}>
            {heading}
          </p>
          {#if group.publicationRoutes?.length}
            <div class="flex flex-wrap items-center gap-x-4">
              {#each group.publicationRoutes as route (route.type)}
                <a
                  href={route.href}
                  class="inline-flex min-h-10 items-center py-1 text-sm font-medium text-primary-text underline-offset-4 hover:underline"
                >{browsePublicationLabel(route.type)}</a>
              {/each}
            </div>
          {:else if group.viewAllHref}
            <a
              href={group.viewAllHref}
              class="inline-flex min-h-10 items-center py-1 text-sm font-medium text-primary-text underline-offset-4 hover:underline"
              aria-label={allLabel}
            >
              {copy.allResults}
            </a>
          {/if}
        </div>
        <ul
          id={`${scopeId}-listbox-${group.type}`}
          aria-labelledby={headingId}
          class="grid grid-cols-1 gap-1"
          role="listbox"
        >
          {#each group.items as item (item.id)}
            {@const isActive = search.active === item}
            <li role="presentation">
              <button
                id={search.itemId(item)}
                aria-selected={isActive}
                class={cn(
                  "hover:bg-muted flex w-full min-w-0 items-start gap-3 rounded-md px-2 py-2 text-left transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  isActive && "bg-muted",
                )}
                onclick={() => search.navigate(item)}
                onfocus={() => search.select(item)}
                onkeydown={(event) => search.keydown(event, item)}
                role="option"
                type="button"
              >
                <Icon class="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                <span class="min-w-0 flex-1">
                  <span class="flex min-w-0 items-start gap-1.5">
                    <span class="min-w-0 break-words font-medium [overflow-wrap:anywhere]">{item.title}</span>
                    {#if item.external}
                      <ExternalLinkIcon
                        aria-hidden="true"
                        class="size-3.5 shrink-0 text-muted-foreground"
                      />
                    {/if}
                  </span>
                  {#if item.description || item.code}
                    <span class="flex min-w-0 flex-wrap items-baseline gap-x-2 text-sm text-muted-foreground">
                      {#if group.type === "youngEvents" && item.description}
                        {#each item.description.split(" · ") as detail, index (index)}
                          <span class="min-w-0 text-pretty [overflow-wrap:anywhere]">{detail}</span>
                        {/each}
                      {:else if item.description}
                        <span class={group.type === "publications" || group.type === "rooms" ? "text-pretty [overflow-wrap:anywhere]" : "truncate"}>
                          {item.description}
                        </span>
                      {/if}
                      {#if item.code}<TruncatedCode class="shrink-0" text={item.code} />{/if}
                    </span>
                  {/if}
                </span>
              </button>
            </li>
          {/each}
        </ul>
      </div>
    {/each}
  </div>
{/if}

{#if (search.phase === "ready" || search.phase === "empty") && (publicationBrowse.length || showTimetable)}
  <div class="flex flex-wrap items-center gap-x-5 px-4 text-sm font-medium text-primary-text">
    {#each publicationBrowse as type (type)}
      <a
        class="inline-flex min-h-11 items-center py-2 underline-offset-4 hover:underline"
        href={publicationListHref({ type, query: question, fold: true })}
      >{browsePublicationLabel(type)}</a>
    {/each}
    {#if showTimetable}
      <a
        class="inline-flex min-h-11 items-center py-2 underline-offset-4 hover:underline"
        href="/catalog/bus"
      >{copy.shuttleTimetable}</a>
    {/if}
  </div>
{/if}

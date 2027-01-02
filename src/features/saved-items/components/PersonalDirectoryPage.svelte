<script lang="ts">
import CollectionPage from "#lib/components/CollectionPage.svelte";
import DirectoryTabs from "#lib/components/DirectoryTabs.svelte";
import EmptyState from "#lib/components/EmptyState.svelte";
import SearchField from "#lib/components/SearchField.svelte";
import { getShellCopy } from "#lib/components/shell/app-shell-actions.js";
import { Button } from "#lib/components/ui/button/index.js";
import * as NativeSelect from "#lib/components/ui/native-select/index.js";
import { getShellViewer } from "#lib/shell/shell-viewer.js";
import ActivityFollow from "@/features/activities/components/ActivityFollow.svelte";
import { activityHref } from "@/features/activities/lib/activity";
import { activityDirectoryCopy } from "@/features/activities/lib/directory-copy";
import { periodText } from "@/features/agent/lib/timeline";
import { publicationDetailHref } from "@/features/publications/lib/publication-page-navigation";
import YoungReminderSettings from "@/features/young/components/YoungReminderSettings.svelte";
import { youngDateTime } from "@/features/young/lib/young-event-display";
import { directoryHref, savedOrganizersPath } from "@/lib/navigation/directory";
import { createFilterDraft } from "@/lib/navigation/filter-draft.svelte";
import { formatMessage } from "@/shared/lib/format-message";
import { browser } from "$app/env";
import { page } from "$app/state";
import { savedItemPaths } from "../lib/saved-target";
import type { PersonalDirectory } from "../server/directory-page";
import SaveButton from "./SaveButton.svelte";

let { selection }: { selection: PersonalDirectory } = $props();
const draft = createFilterDraft(() => ({
  search: selection.search,
  type: selection.type,
}));
const viewer = getShellViewer();
const shell = getShellCopy();
const labels = $derived(shell().shell.directory);
const publicationType = $derived(
  selection.layout === "records" ? selection.publicationType : undefined,
);
const readable = $derived(
  !browser ||
    ($viewer.status === "ready" && $viewer.viewer?.id === selection.owner),
);
const title = $derived(
  selection.global
    ? shell().nav.saved
    : publicationType
      ? shell().nav[publicationType === "news" ? "news" : "notices"]
      : selection.layout === "organizers"
        ? shell().nav.youngOrganizers
        : selection.type
          ? labels.types[selection.type]
          : shell().nav.youngEvents,
);
const names = $derived(new Intl.ListFormat(page.data.locale));
const paging = $derived(selection.pagination);
const placeholder = $derived(labels.scopedSearch);
const browseHref = $derived(
  selection.global
    ? selection.type
      ? savedItemPaths[selection.type]
      : "/campus"
    : publicationType
      ? directoryHref(page.url, {
          list: null,
          search: null,
        })
      : page.url.pathname,
);
</script>

<svelte:head><title>{title} · Life@USTC</title></svelte:head>
{#if readable}
  <CollectionPage {title} panel={false}>
    {#snippet before()}<DirectoryTabs />{/snippet}
    {#snippet toolbar()}
      <form method="GET" use:draft.autoSubmit onsubmit={draft.submit} data-sveltekit-reset="false" data-sveltekit-replacestate action={page.url.pathname} class="flex min-w-0 flex-wrap items-center gap-2" role="search" aria-label={placeholder}>
        <input type="hidden" name="list" value="saved" />
        {#if selection.layout === "events" && selection.includeOrganizers}
          <input type="hidden" name="include" value="organizers" />
        {/if}
        <div class="min-w-0 flex-[1_1_12rem]">
          <SearchField id={selection.global ? "global-search-page-input" : "directory-search"} name={selection.key} value={draft.values.search} oninput={(event) => draft.update({search: event.currentTarget.value})} {placeholder} label={placeholder} maxlength={200} />
        </div>
        {#if selection.global}
          <NativeSelect.Root class="min-w-28 max-w-full" name="type" aria-label={labels.allTypes} value={draft.values.type} onchange={(event) => draft.update({type: event.currentTarget.value})}>
            <option value="">{labels.allTypes}</option>
            {#each Object.entries(labels.types) as [type,name] (type)}
              <option value={type}>{name}</option>
            {/each}
          </NativeSelect.Root>
        {/if}
        {#if selection.search}
          <Button variant="ghost" href={directoryHref(page.url,{[selection.key]:null})}>{labels.clear}</Button>
        {/if}
      </form>
      {#if selection.layout === "events"}
        <div class="flex flex-wrap items-center justify-between gap-2 text-sm">
          <a class="inline-flex min-h-11 items-center gap-2 text-primary-text hover:underline"
            href={directoryHref(page.url,{include:selection.includeOrganizers ? null : "organizers"})}>
            {selection.includeOrganizers ? labels.directOnly : labels.includeOrganizers}
          </a>
          <a class="text-primary-text hover:underline" href={savedOrganizersPath}>{selection.copy.manageOrganizers}</a>
        </div>
      {:else if selection.layout === "organizers"}
        <p class="text-sm text-muted-foreground">{labels.effects.organizer}</p>
      {/if}
    {/snippet}
    {#if !selection.data.length}
      <EmptyState variant="results" title={selection.search ? labels.noMatches : selection.layout === "records" ? labels.empty : selection.layout === "events" ? selection.copy.emptyEvents : selection.copy.emptyOrganizers}>
        {#if selection.layout === "records" && !selection.search}<p class="mb-3 text-muted-foreground">{labels.emptyHint}</p>{/if}
        <Button variant="outline" class="h-auto max-w-full whitespace-normal [overflow-wrap:anywhere]" href={browseHref}>{labels.browse}</Button>
      </EmptyState>
    {:else}
      <ul class="@container/personal min-w-0 divide-y border-y [overflow-wrap:anywhere]" data-personal-results="saved">
        {#if selection.layout === "records"}
          {#each selection.data as item (item.type + "/" + item.id)}
            <li class="flex min-w-0 items-center gap-3 py-3" data-record-id={item.id}>
              <a class="grid min-h-11 min-w-0 flex-1 grid-cols-1 content-center gap-1 hover:text-primary-text [overflow-wrap:anywhere]"
                href={publicationType && item.type === "publication"
                  ? publicationDetailHref(item.id, page.url.pathname + page.url.search, publicationType)
                  : item.path}>
                {#if selection.global}<span class="flex items-center gap-1.5 text-xs text-muted-foreground">{labels.types[item.type]}</span>{/if}
                <span class="font-medium">{item.title}</span>
                {#if item.subtitle}<span class="text-sm text-muted-foreground">{item.subtitle}</span>{/if}
              </a>
              <SaveButton compact type={item.type} id={item.id} name={item.title} />
            </li>
          {/each}
        {:else if selection.layout === "events"}
          {@const copy = selection.copy}
          {#each selection.data as row (row.activityId)}
            <li class="flex min-w-0 items-start gap-3 py-4 @max-[19rem]/personal:flex-col" data-record-id={row.activityId}>
              <div class="grid min-w-0 flex-1 grid-cols-1 gap-2 @max-[19rem]/personal:w-full">
                <a class="font-medium hover:underline [overflow-wrap:anywhere]" href={activityHref(row.activityId)}>{row.name}</a>
                <p class="text-sm text-muted-foreground [overflow-wrap:anywhere]">
                  {row.source === "notice" ? periodText(row, activityDirectoryCopy(page.data.locale).period) : youngDateTime(row.startAt) ?? copy.unknown}{row.location ? ` · ${row.location}` : ""}
                </p>
                {#if row.source === "young"}
                  {#if row.organizerNames.length}
                    <p class="text-sm text-muted-foreground [overflow-wrap:anywhere]">{formatMessage(copy.organizerFavoriteReason,{names:names.format(row.organizerNames)})}
                      {#if row.directFavorite}<span class="block">{copy.directFavoriteReason}</span>{/if}
                    </p>
                  {/if}
                  {#if row.directFavorite}
                    <YoungReminderSettings id={row.youngId} {copy} />
                  {/if}
                {/if}
              </div>
              <ActivityFollow compact activityId={row.activityId} locale={page.data.locale} title={row.name} />
            </li>
          {/each}
        {:else}
          {#each selection.data as row (row.organizerId)}
            <li class="flex min-w-0 flex-wrap items-center justify-between gap-3 py-4" data-record-id={row.organizerId}>
              {#if row.hasDetail}
                <a class="font-medium hover:underline [overflow-wrap:anywhere]" href={`/catalog/young-organizers/${encodeURIComponent(row.organizerId)}`}>{row.name}</a>
              {:else}<span class="font-medium [overflow-wrap:anywhere]">{row.name}</span>{/if}
              <SaveButton compact type="organizer" id={row.organizerId} name={row.name} />
            </li>
          {/each}
        {/if}
      </ul>
    {/if}
    {#if paging.totalPages > 1}
      <nav class="flex items-center justify-center gap-4" aria-label={title}>
        {#if paging.page > 1}<Button variant="outline" href={directoryHref(page.url,{page:paging.page-1})}>{labels.previous}</Button>{/if}
        <span class="text-sm tabular-nums">{paging.page} / {paging.totalPages}</span>
        {#if paging.page < paging.totalPages}<Button variant="outline" href={directoryHref(page.url,{page:paging.page+1})}>{labels.next}</Button>{/if}
      </nav>
    {/if}
  </CollectionPage>
{/if}

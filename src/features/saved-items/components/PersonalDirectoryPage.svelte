<script lang="ts">
import StarIcon from "@lucide/svelte/icons/star";
import CollectionPage from "#lib/components/CollectionPage.svelte";
import DirectoryTabs from "#lib/components/DirectoryTabs.svelte";
import EmptyState from "#lib/components/EmptyState.svelte";
import SearchField from "#lib/components/SearchField.svelte";
import { getShellCopy } from "#lib/components/shell/app-shell-actions.js";
import { Button } from "#lib/components/ui/button/index.js";
import * as NativeSelect from "#lib/components/ui/native-select/index.js";
import { getShellViewer } from "#lib/shell/shell-viewer.js";
import YoungSubscriptionControl from "@/features/young/components/YoungSubscriptionControl.svelte";
import { youngDateTime } from "@/features/young/lib/young-event-display";
import {
  directoryHref,
  followedOrganizersPath,
} from "@/lib/navigation/directory";
import { formatMessage } from "@/shared/lib/format-message";
import { browser } from "$app/env";
import { page } from "$app/state";
import { savedItemPaths } from "../lib/saved-target";
import type { PersonalDirectory } from "../server/directory-page";
import SaveButton from "./SaveButton.svelte";

let { selection }: { selection: PersonalDirectory } = $props();
const viewer = getShellViewer();
const shell = getShellCopy();
const labels = $derived(shell().shell.directory);
const readable = $derived(
  !browser ||
    ($viewer.status === "ready" && $viewer.viewer?.id === selection.owner),
);
const title = $derived(
  selection.global
    ? shell().nav.saved
    : selection.list === "following"
      ? shell().nav.youngOrganizers
      : selection.type
        ? labels.types[selection.type]
        : shell().nav.youngEvents,
);
const names = $derived(new Intl.ListFormat(page.data.locale));
const paging = $derived(selection.pagination);
const placeholder = $derived(
  selection.list === "saved" ? labels.scopedSearch : labels.search,
);
</script>

<svelte:head><title>{title} · Life@USTC</title></svelte:head>
{#if readable}
  <CollectionPage {title} panel={false}>
    {#snippet before()}<DirectoryTabs />{/snippet}
    {#snippet toolbar()}
      <form method="GET" action={page.url.pathname} class="flex min-w-0 flex-wrap items-center gap-2" role="search" aria-label={placeholder}>
        <input type="hidden" name="list" value={selection.list} />
        <div class="min-w-0 flex-[1_1_12rem]">
          <SearchField id={selection.global ? "global-search-page-input" : "directory-search"} name={selection.key} value={selection.search} {placeholder} label={placeholder} maxlength={200} />
        </div>
        {#if selection.global}
          <NativeSelect.Root class="min-w-28 max-w-full" name="type" aria-label={labels.allTypes} value={selection.type ?? ""}>
            <option value="">{labels.allTypes}</option>
            {#each Object.entries(labels.types) as [type,name] (type)}
              <option value={type}>{name}</option>
            {/each}
          </NativeSelect.Root>
        {/if}
        <Button type="submit" class="min-h-11 md:min-h-9">{labels.search}</Button>
        {#if selection.search}
          <Button variant="ghost" href={directoryHref(page.url,{[selection.key]:null})}>{labels.clear}</Button>
        {/if}
      </form>
      {#if selection.list === "tracked"}
        <div class="flex flex-wrap items-center justify-between gap-2 text-sm">
          <p class="text-muted-foreground">{labels.trackedHint}</p>
          <a class="text-primary-text hover:underline" href={followedOrganizersPath}>{selection.copy.manageOrganizers}</a>
        </div>
      {:else if selection.list === "saved"}
        <p class="text-sm text-muted-foreground">{labels.savedHint}</p>
      {/if}
    {/snippet}
    {#if !selection.data.length}
      <EmptyState variant="results" title={selection.search ? labels.noMatches : selection.list === "saved" ? labels.empty : selection.list === "tracked" ? selection.copy.emptyEvents : selection.copy.emptyOrganizers}>
        {#if selection.list === "saved" && !selection.search}<p class="mb-3 text-muted-foreground">{labels.emptyHint}</p>{/if}
        <Button variant="outline" class="h-auto max-w-full whitespace-normal [overflow-wrap:anywhere]" href={selection.global ? selection.type ? savedItemPaths[selection.type] : "/campus" : page.url.pathname}>{labels.browse}</Button>
      </EmptyState>
    {:else}
      <ul class="@container/personal min-w-0 divide-y border-y [overflow-wrap:anywhere]" data-personal-results={selection.list}>
        {#if selection.list === "saved"}
          {#each selection.data as item (item.path)}
            <li class="flex min-w-0 items-center gap-3 py-3" data-record-id={item.id}>
              <a class="grid min-h-11 min-w-0 flex-1 grid-cols-1 content-center gap-1 hover:text-primary-text [overflow-wrap:anywhere]" href={item.path}>
                {#if selection.global}<span class="flex items-center gap-1.5 text-xs text-muted-foreground"><StarIcon aria-hidden="true" class="size-3 text-amber-600" />{labels.types[item.type]}</span>{/if}
                <span class="font-medium">{item.title}</span>
                {#if item.subtitle}<span class="text-sm text-muted-foreground">{item.subtitle}</span>{/if}
              </a>
              <SaveButton compact type={item.type} id={item.id} name={item.title} />
            </li>
          {/each}
        {:else if selection.list === "tracked"}
          {@const copy = selection.copy}
          {#each selection.data as row (row.youngId)}
            <li class="flex min-w-0 items-start gap-3 py-4 @max-[19rem]/personal:flex-col" data-record-id={row.youngId}>
              <div class="grid min-w-0 flex-1 grid-cols-1 gap-2 @max-[19rem]/personal:w-full">
                <a class="font-medium hover:underline [overflow-wrap:anywhere]" href={`/catalog/young-events/${encodeURIComponent(row.youngId)}`}>{row.name}</a>
                <p class="text-sm text-muted-foreground [overflow-wrap:anywhere]">{youngDateTime(row.startAt) ?? copy.unknown}{row.location ? ` · ${row.location}` : ""}</p>
                {#if row.organizerNames.length}
                  <p class="text-sm text-muted-foreground [overflow-wrap:anywhere]">{formatMessage(copy.organizerFavoriteReason,{names:names.format(row.organizerNames)})}
                    {#if row.directFavorite}<span class="block">{copy.directFavoriteReason}</span>{/if}
                  </p>
                {/if}
                {#if row.directFavorite}
                  <YoungSubscriptionControl id={row.youngId} {copy} initialState={{ ...row.directFavorite, subscribed: true }} />
                {/if}
              </div>
              <SaveButton compact type="event" id={row.youngId} name={row.name} />
            </li>
          {/each}
        {:else}
          {#each selection.data as row (row.organizerId)}
            <li class="flex min-w-0 flex-wrap items-center justify-between gap-3 py-4" data-record-id={row.organizerId}>
              {#if row.hasDetail}
                <a class="font-medium hover:underline [overflow-wrap:anywhere]" href={`/catalog/young-organizers/${encodeURIComponent(row.organizerId)}`}>{row.name}</a>
              {:else}<span class="font-medium [overflow-wrap:anywhere]">{row.name}</span>{/if}
              <YoungSubscriptionControl id={row.organizerId} kind="organizers" copy={selection.copy} initialState={{subscribed:true}} compact />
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

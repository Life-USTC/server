<script lang="ts">
import BookOpenIcon from "@lucide/svelte/icons/book-open";
import ClipboardCheckIcon from "@lucide/svelte/icons/clipboard-check";
import ExternalLinkIcon from "@lucide/svelte/icons/external-link";
import ClassIcon from "@lucide/svelte/icons/graduation-cap";
import LinkIcon from "@lucide/svelte/icons/link";
import ListTodoIcon from "@lucide/svelte/icons/list-todo";
import TeacherIcon from "@lucide/svelte/icons/user-round";
import CollectionEmpty from "#lib/components/CollectionEmpty.svelte";
import TruncatedCode from "#lib/components/TruncatedCode.svelte";
import { Button } from "#lib/components/ui/button/index.js";
import { Separator } from "#lib/components/ui/separator/index.js";
import { Spinner } from "#lib/components/ui/spinner/index.js";
import type { LayoutCopy } from "#lib/shell/layout-server-data.js";
import { cn } from "#lib/utils.js";
import type { GlobalSearch } from "@/features/search/lib/global-search.svelte";
import type { GlobalSearchResultGroupType } from "@/features/search/server/global-search-types";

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

const groupIcons: Record<GlobalSearchResultGroupType, typeof BookOpenIcon> = {
  courses: BookOpenIcon,
  homeworks: ClipboardCheckIcon,
  links: LinkIcon,
  sections: ClassIcon,
  teachers: TeacherIcon,
  todos: ListTodoIcon,
};

const exampleTypes = ["courses", "sections", "teachers", "links"] as const;
const scopeId = $derived(search.scopeId);
</script>

{#if search.phase === "searching"}
  <div class="flex items-center justify-center gap-2 px-2 py-10 text-sm text-muted-foreground" role="status">
    <Spinner class="size-4 shrink-0" />
    <span>{copy.searching}</span>
  </div>
{:else if search.phase === "initial" && !search.dialog}
  <div class="grid grid-cols-1 gap-2">
    <p class="text-sm font-medium text-muted-foreground" id="global-search-examples">{copy.examplesLabel}</p>
    <div class="flex flex-wrap gap-2" aria-labelledby="global-search-examples" role="group">
      {#each exampleTypes as type (type)}
        {@const query = copy.examples[type]}
        <Button
          icon={groupIcons[type]}
          size="sm"
          title={copy.groups[type]}
          variant="secondary"
          onclick={() => applyQuery(query)}
        >
          {query}
        </Button>
      {/each}
    </div>
  </div>
{:else if search.phase === "initial" || search.phase === "hint"}
  <p class="px-2 py-6 text-center text-muted-foreground text-sm">
    {copy.hint}
  </p>
{:else if search.phase === "failed"}
  <div class="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 px-2 py-6 text-sm [@media(max-height:30rem)]:py-1">
    <p role="alert">{copy.loadFailed}</p>
    <Button size="sm" variant="outline" onclick={search.retry}>{copy.retry}</Button>
  </div>
{:else if search.phase === "empty"}
  <div role="status">
    <CollectionEmpty
      title={copy.noResults}
      variant={search.dialog ? "compact" : "filter-clear"}
      clearFilterLabel={copy.clearSearch}
      onClearFilter={() => applyQuery("")}
    />
  </div>
{:else}
  <div aria-label={copy.title} id={`${scopeId}-listbox`} role="listbox">
    {#each search.groups as group, groupIndex (group.type)}
      {@const Icon = groupIcons[group.type]}
      {#if groupIndex > 0}
        <Separator decorative class="my-2" />
      {/if}
      <div class="px-2 py-1">
        <p
          class="px-2 py-1 font-medium text-muted-foreground text-xs uppercase tracking-wide"
          id={`${scopeId}-group-${group.type}`}
        >
          {copy.groups[group.type]}
        </p>
        <ul
          aria-labelledby={`${scopeId}-group-${group.type}`}
          class="grid grid-cols-1 gap-1"
          role="group"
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
                      {#if item.description}<span class="truncate">{item.description}</span>{/if}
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

<script lang="ts">
import XIcon from "@lucide/svelte/icons/x";
import SearchField from "#lib/components/SearchField.svelte";
import { Button } from "#lib/components/ui/button/index.js";
import { type ApiDocsGroup, filterApiDocsGroups } from "../lib/docs-navigation";

let {
  groups,
  activeHref,
  labels,
  clear,
  onSelect,
}: {
  groups: ApiDocsGroup[];
  activeHref: string;
  labels: {
    navigationLabel: string;
    filter: string;
    filterHint: string;
    noMatches: string;
  };
  clear: string;
  onSelect?: () => void;
} = $props();

const id = $props.id();
let query = $state("");
let input = $state<HTMLInputElement | null>(null);
const visible = $derived(filterApiDocsGroups(groups, query));

function select(event: MouseEvent) {
  if (
    event.button !== 0 ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey
  )
    return;
  query = "";
  onSelect?.();
}

function clearFilter() {
  query = "";
  input?.focus();
}

// Keep the current route visible without moving the page or the sheet.
function showSelection(list: HTMLElement) {
  const active = activeHref;
  const filtering = query.trim().length > 0;
  function position() {
    if (filtering) {
      list.scrollTop = 0;
      return;
    }
    const current = list.querySelector<HTMLAnchorElement>(
      'a[aria-current="page"]',
    );
    if (
      !current ||
      current.getAttribute("href") !== active ||
      !list.clientHeight
    )
      return;
    const bounds = list.getBoundingClientRect();
    const link = current.getBoundingClientRect();
    if (link.top < bounds.top || link.bottom > bounds.bottom) {
      list.scrollTop +=
        link.top - bounds.top - (bounds.height - link.height) / 2;
    }
  }
  const observer = new ResizeObserver(position);
  observer.observe(list);
  const frame = requestAnimationFrame(position);
  return () => {
    observer.disconnect();
    cancelAnimationFrame(frame);
  };
}
</script>

<nav class="api-docs-navigation" aria-label={labels.navigationLabel}>
  <div class="flex min-w-0 items-center gap-1">
    <SearchField id={id} bind:ref={input} bind:value={query} label={labels.filter} placeholder={labels.filterHint} />
    {#if query}
      <Button icon={XIcon} variant="ghost" size="icon-sm" aria-label={clear} title={clear} onclick={clearFilter} />
    {/if}
  </div>
  <div class="api-docs-routes" {@attach showSelection}>
    {#each visible as group (group.name)}
      <section class="api-docs-nav-group">
        <h2>{group.name}</h2>
        <ul>
          {#each group.tags as tag (tag.href)}
            <li>
              <a
                aria-current={activeHref === tag.href ? "page" : undefined}
                class="api-docs-nav-tag"
                href={tag.href}
                onclick={select}
              >{tag.displayName}</a>
              <ul>
                {#each tag.operations as operation (operation.href)}
                  <li>
                    <a
                      aria-current={activeHref === operation.href ? "page" : undefined}
                      class="api-docs-nav-operation"
                      href={operation.href}
                      onclick={select}
                      title={`${operation.method.toUpperCase()} ${operation.path}`}
                    >
                      <span class="api-docs-method" data-method={operation.method}>{operation.method.toUpperCase()}</span>
                      <span class="api-docs-operation-label">{operation.summary}</span>
                      {#if query.trim()}
                        <span class="col-span-full font-mono font-semibold text-xs [overflow-wrap:anywhere]">{operation.path}</span>
                      {/if}
                    </a>
                  </li>
                {/each}
              </ul>
            </li>
          {/each}
        </ul>
      </section>
    {:else}
      <p role="status" class="py-4 text-center text-sm text-muted-foreground">{labels.noMatches}</p>
    {/each}
  </div>
</nav>

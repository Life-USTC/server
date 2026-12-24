<script lang="ts">
import { getShellCopy } from "#lib/components/shell/app-shell-actions.js";
import {
  type Directory,
  type DirectoryList,
  directoryHref,
  directoryLists,
} from "@/lib/navigation/directory";
import { page } from "$app/state";

const shell = getShellCopy();
const labels = $derived(shell().shell.directory);
const url = $derived(page.shallow?.url ?? page.url);
const list = $derived(url.searchParams.get("list"));
const choices = $derived<readonly DirectoryList[]>(
  directoryLists[url.pathname as Directory] ?? [],
);
function href(value: DirectoryList | null) {
  const pathname = url.pathname;
  if (value === list) return url.pathname + url.search;

  const changes: Record<string, string | null> = {
    list: value,
    calendarLink: null,
  };
  if (pathname === "/catalog/sections" && value !== "saved") {
    changes.kind = null;
    if (url.searchParams.get("groupBy") === "flat") changes.groupBy = null;
  }
  if (pathname === "/catalog/young-events") changes.include = null;
  if (pathname === "/search") {
    changes.type = null;
    changes.scope = null;
  }
  if (pathname === "/catalog/rooms") {
    const q = url.searchParams;
    changes[value ? "search" : "room"] = q.get(value ? "room" : "search");
    changes[value ? "room" : "search"] = null;
  }
  if (pathname === "/catalog/links") changes.isPinned = null;
  if (pathname === "/news") {
    const q = url.searchParams;
    changes[value ? "search" : "query"] = q.get(value ? "query" : "search");
    changes[value ? "query" : "search"] = null;
  }
  return directoryHref(url, changes);
}
</script>

{#if choices.length}
  <nav aria-label={labels.lists} data-directory-lists class="inline-flex w-fit max-w-full flex-wrap items-center gap-0.5 rounded-lg border bg-muted/50 p-0.5 text-sm">
    {#each [null,...choices] as choice (choice ?? "all")}
      <a class="flex min-h-9 items-center rounded-md border border-transparent px-3 font-medium text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring aria-[current=page]:border-border aria-[current=page]:bg-card aria-[current=page]:font-semibold aria-[current=page]:text-foreground aria-[current=page]:shadow-sm pointer-coarse:min-h-11"
        href={href(choice)} data-sveltekit-preload-data={choice ? "off" : undefined}
        aria-current={list === choice ? "page" : undefined}
      >{labels[choice ?? "all"]}</a>
    {/each}
  </nav>
{/if}

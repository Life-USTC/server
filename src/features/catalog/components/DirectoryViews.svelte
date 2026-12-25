<script lang="ts">
import ArrowUpRight from "@lucide/svelte/icons/arrow-up-right";
import CalendarIcon from "@lucide/svelte/icons/calendar";
import ListIcon from "@lucide/svelte/icons/list";
import UsersIcon from "@lucide/svelte/icons/users";
import XIcon from "@lucide/svelte/icons/x";
import type { Snippet } from "svelte";
import DirectoryTabs from "#lib/components/DirectoryTabs.svelte";
import { getShellCopy } from "#lib/components/shell/app-shell-actions.js";
import { directoryHref } from "@/lib/navigation/directory";
import { page } from "$app/state";

let {
  filters,
  sourceLabels = [],
  tools,
}: {
  tools?: Snippet;
  sourceLabels?: string[];
  filters: Record<string, string | undefined>;
} = $props();
const shell = getShellCopy();
const labels = $derived(shell().shell.directory);
const path = $derived(page.url.pathname);
const group = $derived(
  filters.groupBy || (filters.list === "saved" ? "semester" : "flat"),
);
const modes = [
  { id: "flat", icon: ListIcon },
  { id: "teacher", icon: UsersIcon },
  { id: "semester", icon: CalendarIcon },
] as const;
const source = $derived(
  Object.entries(filters).filter(([key]) => key.startsWith("sections.")),
);
const teacherHref = $derived.by(() => {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value && !["sort", "order", "groupBy", "page"].includes(key))
      query.set(`sections.${key}`, value);
  }
  if (!query.size) query.set("sections.any", "1");
  return `/catalog/teachers?${query}`;
});
function removeSource() {
  return directoryHref(
    page.url,
    Object.fromEntries(source.map(([key]) => [key, null])),
  );
}
</script>

<div class="@container/directory flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2">
  <DirectoryTabs />
  {#if path === "/catalog/sections"}
    <div class="flex min-w-0 grow flex-wrap items-center gap-x-3 gap-y-2">
      <nav aria-label={labels.grouping} data-section-grouping class="flex min-w-0 flex-wrap items-stretch gap-0.5 rounded-lg border bg-muted/50 p-0.5 text-sm max-sm:grow @max-[16rem]/directory:w-full @max-[16rem]/directory:flex-col">
        {#each modes as mode (mode.id)}
          <a class="flex min-h-9 min-w-0 flex-auto items-center justify-center gap-1 rounded-md border border-transparent px-2 text-center font-medium text-balance text-muted-foreground [overflow-wrap:anywhere] hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11 aria-[current=page]:border-border aria-[current=page]:bg-card aria-[current=page]:font-semibold aria-[current=page]:text-foreground aria-[current=page]:shadow-sm sm:px-3"
            aria-current={group === mode.id ? "page" : undefined}
            href={directoryHref(page.url,{groupBy:mode.id === "flat" ? filters.list === "saved" ? "flat" : null : mode.id})}>
            <mode.icon class="hidden size-4 shrink-0 @min-[22rem]/directory:block" aria-hidden="true" />{labels[mode.id]}
          </a>
        {/each}
      </nav>
      <a href={teacherHref} class="mr-auto flex min-h-9 min-w-0 items-center gap-1 text-sm font-medium text-primary-text hover:underline">
        {labels.related}<ArrowUpRight aria-hidden="true" class="size-4" />
      </a>
      {@render tools?.()}
    </div>
  {:else if path === "/catalog/teachers"}
    {#if source.length}
      <div class="flex min-w-0 flex-wrap items-center gap-2 rounded-lg bg-primary-text/5 p-3 text-sm">
        <a href={directoryHref({pathname:"/catalog/sections",search:""},Object.fromEntries(source.map(([key,value]) => [key.slice(9),value])))} class="font-medium text-primary-text hover:underline">{labels.source}</a>
        {#each sourceLabels as label,index (index)}
          <span class="min-w-0 rounded-md bg-muted px-2 py-1 [overflow-wrap:anywhere]">{label}</span>
        {/each}
        <a href={removeSource()} class="ml-auto flex min-h-8 items-center gap-1 text-muted-foreground hover:underline"><XIcon class="size-4" aria-hidden="true" />{labels.removeSource}</a>
      </div>
    {:else if filters.list === "saved"}
      <a class="w-fit text-sm text-primary-text hover:underline" href="/catalog/teachers?sections.list=saved">{labels.savedTeachers}</a>
    {/if}
  {/if}
</div>

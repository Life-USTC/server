<script lang="ts">
import type { ActivitySourceFilter } from "@/features/activities/server/directory";
import { page } from "$app/state";
import { activityDirectoryCopy } from "../lib/directory-copy";

let {
  source = "all",
  locale,
}: {
  source?: ActivitySourceFilter;
  locale: string;
} = $props();

const copy = $derived(activityDirectoryCopy(locale));
const sources: ActivitySourceFilter[] = ["all", "young", "notice"];

function sourceHref(value: ActivitySourceFilter) {
  const params = new URLSearchParams(page.url.search);
  params.delete("page");
  if (value === "all") params.delete("source");
  else params.set("source", value);
  if (value === "notice") {
    for (const name of [
      "active",
      "activityLevel",
      "category",
      "module",
      "organizerId",
      "organizationId",
      "capacity",
      "appliedCount",
    ]) {
      params.delete(name);
      params.delete(name + "Op");
      params.delete(name + "Max");
    }
    if (params.get("timeBasis") === "registration") params.delete("timeBasis");
    if (params.get("order") === "closing") params.delete("order");
  }
  return page.url.pathname + (params.size ? `?${params}` : "");
}
</script>

<nav aria-label={copy.source} class="inline-flex w-fit max-w-full flex-wrap items-center gap-0.5 rounded-lg border bg-muted/50 p-0.5 text-sm">
  {#each sources as value (value)}
    <a
      href={sourceHref(value)}
      aria-current={source === value ? "page" : undefined}
      class="flex min-h-9 items-center rounded-md border border-transparent px-3 font-medium text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring aria-[current=page]:border-border aria-[current=page]:bg-card aria-[current=page]:text-foreground aria-[current=page]:shadow-sm pointer-coarse:min-h-11"
    >{copy[value]}</a>
  {/each}
</nav>

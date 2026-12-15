<script lang="ts">
import History from "@lucide/svelte/icons/history";
import Search from "@lucide/svelte/icons/search";
import { Button } from "#lib/components/ui/button/index.js";
import type { HomeViewerData } from "@/features/workspace/lib/workspace-controller-types";
import { workspaceTabHref } from "@/features/workspace/lib/workspace-nav";
import { hasWorkspaceSubscriptions } from "@/features/workspace/lib/workspace-subscription-state";

let { signedData }: { signedData: HomeViewerData } = $props();
const hasHistory = $derived(hasWorkspaceSubscriptions(signedData));
const { termSelection: labels, nav } = $derived(signedData.copy.workspace);
const semester = $derived(
  signedData.overview?.calendar?.calendarSemesterPicker.at(-1)?.id,
);
</script>

<section class="grid min-w-0 grid-cols-1 gap-2 px-1 [&_a]:max-w-full [&_a]:text-balance [&_a]:whitespace-normal">
  <h3 class="section-heading">{hasHistory ? labels.title : signedData.copy.subscriptions.noSubscriptions}</h3>
  <p class="record-meta">
    {hasHistory
      ? signedData.overview?.currentTermName ? labels.noCurrentTerm : labels.noCurrentSemester
      : labels.noAnySelection}
  </p>
  <div class="flex flex-wrap items-center gap-x-4 gap-y-1">
    <Button icon={Search} size="sm" href={workspaceTabHref("subscriptions")} class="min-h-11 md:min-h-9">
      {labels.matchByCode}
    </Button>
    <Button href="/catalog/sections" variant="link" size="sm" class="min-h-11 px-0 md:min-h-9">{signedData.copy.common.sections}</Button>
    <Button href="/catalog/courses" variant="link" size="sm" class="min-h-11 px-0 md:min-h-9">{signedData.copy.common.courses}</Button>
  </div>
  {#if hasHistory}
    <nav aria-label={labels.pastTerms} class="flex min-w-0 flex-wrap items-center gap-x-4 border-t pt-1">
      <span class="record-meta flex items-center gap-1.5">
        <History class="size-4" aria-hidden="true" />{labels.pastTerms}
      </span>
      <Button variant="link" size="sm" class="min-h-11 px-0 md:min-h-8" href={workspaceTabHref("homeworks")}>{nav.homeworks.title}</Button>
      <Button variant="link" size="sm" class="min-h-11 px-0 md:min-h-8" href={workspaceTabHref("calendar", { calendarSemester: semester })}>{nav.calendar.title}</Button>
      <Button variant="link" size="sm" class="min-h-11 px-0 md:min-h-8" href={workspaceTabHref("subscriptions")}>{nav.subscriptions.title}</Button>
      <Button variant="link" size="sm" class="min-h-11 px-0 md:min-h-8" href={workspaceTabHref("exams")}>{nav.exams.title}</Button>
    </nav>
  {/if}
</section>

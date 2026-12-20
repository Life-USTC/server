<script lang="ts">
import { onMount } from "svelte";
import CollectionEmpty from "#lib/components/CollectionEmpty.svelte";
import { Badge } from "#lib/components/ui/badge/index.js";
import Table from "#lib/components/ui/table/table.svelte";
import HomeworkDescriptionPreview from "@/features/homeworks/components/HomeworkDescriptionPreview.svelte";
import HomeworkPersonalStatus from "@/features/homeworks/components/HomeworkPersonalStatus.svelte";
import {
  formatHomeworkDueRelativeTime,
  homeworkDeadlineState,
} from "@/features/homeworks/lib/homework-presentation";
import type {
  SectionDetailCopy,
  SectionHomework,
} from "@/features/section-detail/lib/section-detail-controller-types";

let {
  fmtDateTime,
  homeworkCopy,
  homeworks,
  locale,
  showPersonalStatus,
  sectionCopy,
  selectHomework,
}: {
  fmtDateTime: (value: string | Date | null | undefined) => string;
  homeworkCopy: SectionDetailCopy["homeworks"];
  homeworks: SectionHomework[];
  locale: string;
  showPersonalStatus: boolean;
  sectionCopy: SectionDetailCopy["sectionDetail"];
  selectHomework: (homework: SectionHomework) => void | Promise<void>;
} = $props();

let referenceDate = $state(new Date());
const showFlags = $derived(homeworks.some(hasFlags));

function hasFlags(homework: SectionHomework) {
  return (
    homework.isMajor ||
    homework.requiresTeam ||
    (!showPersonalStatus && homework.completionRequired === false)
  );
}

onMount(() => {
  const timer = window.setInterval(() => (referenceDate = new Date()), 60_000);
  return () => window.clearInterval(timer);
});
</script>

{#snippet homeworkFlags(homework: SectionHomework)}
  {#if hasFlags(homework)}
    <div class="flex min-w-0 flex-wrap gap-1.5">
      {#if !showPersonalStatus && homework.completionRequired === false}
        <Badge variant="outline">{homeworkCopy.noCompletionRequired}</Badge>
      {/if}
      {#if homework.isMajor}<Badge variant="outline">{homeworkCopy.tagMajor}</Badge>{/if}
      {#if homework.requiresTeam}<Badge variant="outline">{homeworkCopy.tagTeam}</Badge>{/if}
    </div>
  {/if}
{/snippet}

{#if !homeworks.length}
  <CollectionEmpty variant="quiet" description={sectionCopy.noHomework} />
{:else}
  <div class="min-w-0">
    <Table containerLabel={sectionCopy.homeworkHeading} class="max-md:[&_td]:px-2 max-md:[&_th]:px-2">
      <thead>
        <tr>
          <th scope="col">{sectionCopy.title}</th>
          <th scope="col">{sectionCopy.due}</th>
          {#if showFlags}<th scope="col" class="hidden md:table-cell">{sectionCopy.flags}</th>{/if}
          {#if showPersonalStatus}<th scope="col">{homeworkCopy.myStatus}</th>{/if}
        </tr>
      </thead>
      <tbody>
        {#each homeworks as homework (homework.id)}
          {@const deadline = homeworkDeadlineState(homework.submissionDueAt, referenceDate)}
          <tr class={homework.descriptionPreview ? "max-md:border-b-0" : undefined}>
            <td>
              <button
                class="min-h-11 max-w-full whitespace-normal text-left font-medium text-primary-text underline-offset-4 [overflow-wrap:anywhere] hover:underline md:min-h-6"
                type="button"
                onclick={() => selectHomework(homework)}
              >
                {homework.title}
              </button>
              <HomeworkDescriptionPreview text={homework.descriptionPreview} class="max-md:hidden" />
              <div class="md:hidden">{@render homeworkFlags(homework)}</div>
            </td>
            <td>
              <span class="whitespace-normal tabular-nums">{fmtDateTime(homework.submissionDueAt)}</span>
              {#if deadline !== "unset"}
                <div class="record-meta">{deadline === "overdue" ? sectionCopy.homeworkClosed : sectionCopy.homeworkOpen}</div>
              {/if}
            </td>
            {#if showFlags}<td class="hidden md:table-cell">{@render homeworkFlags(homework)}</td>{/if}
            {#if showPersonalStatus}
              <td>
                <div role="group" aria-label={homeworkCopy.myStatus}>
                  <HomeworkPersonalStatus
                    completed={Boolean(homework.completion)}
                    completionRequired={homework.completionRequired !== false}
                    copy={homeworkCopy}
                    relativeLabel={homework.submissionDueAt ? formatHomeworkDueRelativeTime(homework.submissionDueAt, referenceDate, locale, homeworkCopy.dateTBD) : ""}
                    overdue={deadline === "overdue"}
                  />
                </div>
              </td>
            {/if}
          </tr>
          {#if homework.descriptionPreview}
            <tr class="md:hidden">
              <td colspan={showPersonalStatus ? 3 : 2} class="h-auto pb-3 pt-0">
                <span class="sr-only">{homework.title}</span>
                <HomeworkDescriptionPreview text={homework.descriptionPreview} />
              </td>
            </tr>
          {/if}
        {/each}
      </tbody>
    </Table>
  </div>
{/if}

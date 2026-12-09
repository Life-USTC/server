<script lang="ts">
import { onMount } from "svelte";
import CollectionEmpty from "#lib/components/CollectionEmpty.svelte";
import AgendaEventTitle from "#lib/components/calendar/AgendaEventTitle.svelte";
import { Badge } from "#lib/components/ui/badge/index.js";
import { Button } from "#lib/components/ui/button/index.js";
import Table from "#lib/components/ui/table/table.svelte";
import HomeworkPersonalStatus from "@/features/homeworks/components/HomeworkPersonalStatus.svelte";
import {
  formatHomeworkDueRelativeTime,
  homeworkDeadlineState,
} from "@/features/homeworks/lib/homework-presentation";
import type {
  SectionCopy,
  SectionHomework,
  SectionHomeworkCopy,
} from "./section-homework-tab-types";
export let eventLabel: string;
export let fmtDateTime: (value: string | Date | null | undefined) => string;
export let homeworkCopy: SectionHomeworkCopy;
export let homeworks: SectionHomework[];
export let locale: string;
export let showPersonalStatus = false;
export let sectionCopy: SectionCopy;
export let selectHomework: (homework: SectionHomework) => void | Promise<void>;
let referenceDate = new Date();
onMount(() => {
  const timer = window.setInterval(() => (referenceDate = new Date()), 60_000);
  return () => window.clearInterval(timer);
});
</script>

{#snippet personalStatus(homework: SectionHomework)}
  <div class="flex min-w-0 flex-wrap items-center gap-2">
    <HomeworkPersonalStatus
      completed={Boolean(homework.completion)}
      completionRequired={homework.completionRequired !== false}
      copy={homeworkCopy}
      relativeLabel={homework.submissionDueAt ? formatHomeworkDueRelativeTime(homework.submissionDueAt, referenceDate, locale, homeworkCopy.dateTBD) : ""}
      overdue={homeworkDeadlineState(homework.submissionDueAt, referenceDate) === "overdue"}
    />
    <Button size="sm" variant="link" class="hidden md:inline-flex" onclick={() => selectHomework(homework)}>{homeworkCopy.viewDetails}</Button>
  </div>
{/snippet}

{#snippet homeworkFlags(homework: SectionHomework)}
  {#if (!showPersonalStatus && homework.completionRequired === false) || homework.isMajor || homework.requiresTeam}
    <div class="flex min-w-0 flex-wrap gap-1.5">
      {#if !showPersonalStatus && homework.completionRequired === false}
        <Badge variant="outline">{homeworkCopy.noCompletionRequired}</Badge>
      {/if}
      {#if homework.isMajor}<Badge variant="outline">{homeworkCopy.tagMajor}</Badge>{/if}
      {#if homework.requiresTeam}<Badge variant="outline">{homeworkCopy.tagTeam}</Badge>{/if}
    </div>
  {/if}
{/snippet}

<div >
  {#if homeworks.length === 0}
    <CollectionEmpty variant="quiet" description={sectionCopy.noHomework} />
  {:else}
    <div class="min-w-0">
      <Table class="max-md:[&_td]:px-2 max-md:[&_th]:px-2">
        <thead>
          <tr>
            <th>{sectionCopy.title}</th>
            <th>{sectionCopy.due}</th>
            <th class="hidden md:table-cell">{sectionCopy.flags}</th>
            {#if showPersonalStatus}<th>{homeworkCopy.myStatus}</th>{/if}
          </tr>
        </thead>
        <tbody>
          {#each homeworks as homework}
            {@const deadline = homeworkDeadlineState(homework.submissionDueAt, referenceDate)}
            <tr>
              <td>
                <button
                  class="min-h-11 max-w-full whitespace-normal text-left [overflow-wrap:anywhere] hover:underline"
                  type="button"
                  onclick={() => {
                    selectHomework(homework);
                  }}
                >
                  <AgendaEventTitle prefix={eventLabel} title={homework.title} decorativePrefix />
                </button>
                <div class="md:hidden">{@render homeworkFlags(homework)}</div>
              </td>
              <td>
                <span class="whitespace-normal tabular-nums">{fmtDateTime(homework.submissionDueAt)}</span>
                {#if deadline !== "unset"}
                  <div class="record-meta">{deadline === "overdue" ? sectionCopy.homeworkClosed : sectionCopy.homeworkOpen}</div>
                {/if}
              </td>
              <td class="hidden md:table-cell">{@render homeworkFlags(homework)}</td>
              {#if showPersonalStatus}
                <td><div role="group" aria-label={homeworkCopy.myStatus}>{@render personalStatus(homework)}</div></td>
              {/if}
            </tr>
          {/each}
        </tbody>
      </Table>
    </div>
  {/if}
</div>
